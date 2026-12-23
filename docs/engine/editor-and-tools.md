# The editor, the panels and the tools

How to run it (*Quick start*); the editor's modes: Play, Edit world and the Rig (*The editor*, with
its film cameras, the in-game movie and the intro movie), **Story** (*Story*: the storylines, and *Conversations
with agents*) and **Terrain** (*Terrain*: the ground edited from above); the drawn tracks of
patrols (with a hold till a time and a halt), routes and boats; the panels and tools of Play (*Using it*); the game menu; agents and squads (the Rig's Agent tab, every kind of agent, the skill tree and the animations in overlays beside the figure, swords in both hands); models from real 3D files (the model library and the object editor).

## Quick start

```bash
npm install
npm run dev        # open the printed URL
npm run build      # static build in dist/ (relative paths, works on GitHub Pages)
npm test           # physics + scene tests (node:test)
npm run headless -- campfire 600   # run a scenario without rendering, print what happens
npm run serve      # the app without a bundler (http://localhost:5173/), where Vite cannot run
```

`npm run serve` (`scripts/serve.mjs`) is for machines whose policy does not let esbuild's
executable run (Vite then fails with `spawn EPERM` / "access denied"). It serves the source as
it is, with an import map for `three` and `lil-gui`; nothing is built. So nothing in src/ may
lean on Vite's transforms (`import.meta.glob`, `import.meta.env`) or on node's `require`
(test/unbundled.test.js).

## The editor: Play, Edit world, Rig, Story, Terrain

One page (`index.html`, `src/editor/editor.js`) over one world, the voxel simulation. The bar
at the top has two levels (`src/editor/topBar.js`):

- **The top row**: the modules, each showing what is selected in it: **🌍 Scene: <name> ▾**,
  **🦴 Rig: <object> ▾**, **👥 Groups: <group> ▾**, **📦 Objects: <object> ▾**, **📖 Story: <storyline> ▾**. A click on a module's name makes it active
  (the Scene comes back in the mode it was in); its selection (▾) opens the module's picker: the
  Scene's (save, version history, export / import JSON, a new empty scene, what you saved, every
  scenario); for the Rig, the Groups, the Objects and the Story, their File section (New…, Open… Ctrl+O,
  Export, Import) and *+ Place*. The items themselves are not listed there: File › Open… lists and searches
  them (the Rig's: its agents, and its rig objects, every dog breed, species and stand-in vehicle, the rigged
  objects). The item shown's ⧉ Duplicate, ✎ Rename…, 🗑 Delete… head the module's second row (editor.js `libActs`).
  Esc or a click elsewhere closes it.
- **The second row**: the active module's tools. Scene: ▶ Play · ✎ Edit world · ⛰ Terrain ·
  ◇ Patrols · 🎬 Movie. Rig: the read-outs (its sections are the 🧩 Rig workbench's, at the top of its
  properties, the same for every kind: FEAT-170), the stage's figures on the right. Groups: Members ·
  Formation · Behaviour · Home area · Place (see [*Groups*](#groups-the--groups-module)). Objects: Shape · Edit · Sculpt ·
  Materials · Textures & UV · Physics · Import/Export · Place (see [*Objects*](#objects-the--objects-module)). Story: New
  story, + Scene, + Moment, + Ending, + Talk, 💬 Conversations, ✚ Connect, ✕ Delete, ⤓ / ⤒,
  its counts and **▶ Run**.
- **The selections are used across the editor** and kept in this browser
  (`fireEditor.rigObject`, `fireEditor.storyline`): the Rig's object is what Edit world's
  *+ Add* palette offers first (*From the Rig*) and what the Rig opens on; the Story's storyline is
  the one ▶ Run plays in Play. P, E and Shift+R keep working (P and E in the Rig too; in Edit world, as in 📦 Objects, G moves the gizmo and R turns it; W and T still do); `?mode=` opens a
  mode as before.

The modes:

- **▶ Play** (P): the world runs, with everything under *Using it* below: the tools, the
  walk-through, squads, fire, the weather.
- **✎ Edit world** (E): the world stops at its start. On the left the scene's objects (and its
  zones, in a scene of several); click one there or in the view to select it, drag the arrows to
  move it (up too, onto a deck or a roof), the ring to turn it (W / T switch, or the buttons),
  its parameters on the right; **+ Add** opens a palette of every model (walls, crates, the deck
  with its stairs, houses, characters, fuel, furniture, nature, whole places), then a click puts
  it there. Del removes, Ctrl+D duplicates, Ctrl+Z / Ctrl+Y undo and redo. With nothing selected
  the right shows the world: name, size, voxel size, ground, weather, the fire at start. Every
  change rebuilds the scene (the voxels are made from the description).
  **Terrain** (*+ Add › Nature › Terrain*): the ground of the world shaped by areas (see
  [*Terrain*](world-and-places.md#terrain)). It is laid over the whole world, first in the scene, and what stood on the
  world's ground now sits on it (y *auto*). Selected, its properties list its **areas** in their
  stack order (later ones lie over earlier ones): click one to edit it (the gizmo jumps to it),
  ↑ / ↓ move it in the stack, ⧉ duplicates, ✕ deletes; *+ Hill*, *+ Pit / lake*, *+ Plateau*,
  *+ Patch* (a surface only) and *+ Polygon* add one where the view looks. In the view every
  area's outline is drawn over the ground (the picked one orange); a click on the terrain picks
  the topmost area there. With an area picked, the gizmo's arrows move it over the terrain (the
  up arrow raises or lowers its height), the green ring (T) turns it; Del deletes the area, Ctrl+D
  duplicates it, Esc lets go of it (the terrain stays selected; Esc again: nothing). Its fields:
  name, on / off, shape (rectangle, ellipse, polygon: its corners as `x z; x z; …` metres in its
  own frame), where, size, turn, height (+ raises, − digs), raise / dig or level (flatten at the
  height), edge slope width and profile (smooth, linear, dome; 0: a cliff), roughness, surface,
  and per surface its grass moisture and tall grass, its water / lava level, its snow depth.
  **Patrols** (`editor/patrolPanel.js`, `ai/patrol.js`): with a squad, an enemy group or a soldier
  squad on patrol selected, its properties have a **Patrol** folder and the view shows its drawn
  **path** (a blue line over the ground through its waypoints, the first white, an arrow on each
  leg the way they walk it, both ways for *back and forth*, the leg back to the start dashed for a
  *loop*, a ring where they stop) and **area** (a yellow outline, a box on each corner).
  *✎ Draw path*: each click on the ground adds a waypoint at the end; a click on a leg puts one in
  there. *✎ Draw area*: each click adds a corner (into the nearest edge); *▭ Rect* / *◯ Circle* make
  a 16 × 16 m or 8 m round area round the squad. Drag a handle to move the point; click it to pick
  it: Del deletes it, Esc lets go of it, Enter or Esc ends drawing. A picked waypoint's options:
  pause there (s), look round while waiting, stance (stand / crouch), the pace of the leg to it
  (walk, patrol: weapon at the ready, run). *Clear path* / *Clear area*, *⇄ Reverse*; the order
  (*loop*, *back and forth*, *one way*: they stay at the end), the area's *random* spots or
  *sweep* (rows across it) and the **leash** (m) are in the Parameters. Path and area are text
  params in the object's frame (`patrolPath` "x,z 4s look crouch run; …", `patrolArea` "x,z; …"),
  so they move and turn with it, can be typed too, and are saved, undone and redone with the
  scene. A drawn path takes the place of the model's own patrol (the enemy rectangle, the camp
  patrol's circle); a squad with one patrols it in file as guards of its own team until contact
  (its threat offset unused), then fights as a fire team. On the leash: a man further than the
  leash outside the area (or the path, with no area) breaks off and runs back in, and they do
  not go after a threat that far out. **◇ Patrols** (the Scene's tools in the top bar) shows every squad's path and
  area (Edit: all of the scene's, dim; Play: a debug overlay of the guards' patrols as the
  world has them). In Edit a press on a point of any route or patrol shown picks it and drags it
  straight away: a point of an object that is not selected selects that object first (before,
  only the selected object's points could be pressed, so a route seen with ◇ Patrols needed its
  object selected, or the point picked in the properties, first).
- **🦴 Rig** (R from a selected character or vehicle): a stage of its own (`rig/stage.js`),
  laid out as Edit world: on the left the editor's outliner (the object; a human's or the squad's
  figures, a click selects one, and 🎬 Clips… / 🌳 Skills… beside him; a dragon's, phoenix's,
  helicopter's or vehicle's acts, a click plays one; the hit zones or parts, a click picks one in
  the properties), on the right the properties in a lil-gui panel as Edit world's `#props` (the same
  widgets, fonts and spacing: `.ed-outliner` / `.ed-props` share the editor's CSS), the stage in
  the middle with the FPS and force read-outs, the hint line under it; its sections are the
  🧩 Rig workbench's, docked at the top of the properties, the same for every kind (below). The object is picked in the top bar's **🦴 Rig ▾**: the *soldier* (every clip, loadouts, weapons, gear, hit zones), a *squad*
  (the fire team of `models/squad.js` in formation, playing clips together; pick a member, add a
  flame trooper or a drone operator), the *dragon* (acts, wings, hit zones), the *phoenix* (acts,
  flame wings, hit zones, rebirth), a *car* (idle, drive,
  steer, doors open, burning), a *jet* (idle, taxi, gear up / down, flaps, afterburner, banking)
  a *boat* (idle bob, cruise, turn, rough sea) and a *row boat* (moored, row, four aboard,
  rough sea, holed: it floats by Archimedes, `sim/buoyancy.js`, see [*Floating: Archimedes*](physics-and-sound.md#floating-archimedes-boats-the-carrier)). The soldier's, dragon's and phoenix's zone tables are the
  ones the world's hit tests use, so what you adjust there applies when you play. The vehicles'
  hit parts (car: engine, fuel tank, tyres, cabin; jet: cockpit, fuel tanks, engines, tail, wings;
  boat: hull, engine, fuel tank, cabin; row boat: oars, rowers, hull, a hole in it letting the water in) are `models/vehicleZones.js`, shown, resized and hit on
  click in the rig; the simulation does not use that table yet. A squad, an enemy, the dragon, a
  car or the jet selected in Edit world opens with *Rig the …*; the catacombs (with their phoenix)
  with *Rig the phoenix*. A figure's Agent, Skills and Animate tabs, and the skill tree and the
  animations open beside it, are under [*Agents and squads*](#agents-and-squads-the-rig), below.
- **📖 Story**: the storylines as a graph, played in Play (see *Story* below).
- **⛰ Terrain**: the ground edited from above (see *Terrain* below).

**🌍 Scene ▾**: save the scene in this browser, open what you saved, export / import JSON, a new
empty scene, and every scenario. The drone camp is a world of another scale (a swarm over
kilometres of hills, `camp/stage.js`): it opens as a stage of its own, with a way back. The
old pages `rig.html` and `camp.html` only send you on to the editor (`?mode=rig`,
`?mode=camp`; `?mode=edit` opens Edit world, `?mode=terrain` the Terrain mode, `?mode=story` the Story mode). `node scripts/build-rig-artifact.mjs out.html`
builds the whole editor as one file.

### Film cameras and the in-game movie

**Edit world › + Add › Cinema › Film camera** puts a camera in the world (`models/camera.js`): an
object like the others (saved with the scene, in a place / zone, moved and turned with the gizmo:
turn = pan, *Tilt X* = tilt down, *Tilt Z* = roll), drawn in Edit world as a camera with the
frustum of its lens, its keyframed path and the focus plane, never in Play or in the movie.
Its properties, in folders:

- **Lens**: presets 14 / 24 / 35 / 50 / 85 / 135 / 200 mm, fisheye 8 mm (a wide view bent back by
  strong barrel distortion), anamorphic 35 / 50 mm (2× squeeze: twice the width of view, oval
  bokeh, blue horizontal streaks, a 2.39:1 frame) or any focal length on a sensor (Super 35, full
  frame, APS-C, Super 16, Micro 4/3, large format, IMAX, 2/3"); the field of view is worked out
  from them (`cinema/lens.js`); the frame (letterbox 1.33 … 2.76, or the lens's own).
- **Focus & exposure**: depth of field from the aperture (f-stop), focal length and focus
  distance by the thin lens (manual, on its aim point, or on the subject: a focus pull follows
  it); shutter angle and frame rate (motion blur: 180° at 24 fps is 1/48 s); ISO and exposure
  compensation (auto exposure, or the ISO / aperture / shutter triangle by hand); white balance
  (K) and tint.
- **Effects**: colour grade (neutral, warm, cool, teal & orange, bleach bypass, black & white,
  vintage film, day for night, night vision, thermal — the voxels by their heat, as Play's
  thermal camera), film grain, vignette, chromatic aberration, lens distortion, bloom / glare,
  anamorphic streaks, handheld shake (the dutch angle is under Aim).
- **Aim** (`cinema/aim.js`): where it points and what it looks at. **Pan** (0: along +z, 90: +x)
  and **Tilt** (up +) are fields that turn it live (the frustum with them), and the selected
  camera has an **aim handle** in the view, a yellow ball where it looks: drag it onto a wall, a
  roof, a tree (or into the air) and the camera turns to it. **Looks at**: its own direction
  (pan / tilt), its aim point (the ball, anywhere), what it follows, or any target in the list —
  the place's characters and vehicles by name (*Dragon (koi)*, *Helicopter 1*, *Jeep 1*, *Alpha
  squad – man 3 (rifleman)*, *Boat 1*…) and the objects you aimed at before (*House 1*,
  *Crate 2*). **🎯 Aim at…** then a click in the view picks it: the character or vehicle nearest
  where you clicked, else the object you clicked (named then, the exact spot of it kept, turning
  with it), else that spot of the ground. **Framing** keeps what it looks at on a third of the
  frame (left / right / upper / lower thirds, or custom) instead of the middle, drawn as the
  thirds in its frustum; **Look smoothing** eases the aim after a fast subject; **Roll** (dutch
  angle). **⤓ Keep this direction** turns where it looks now into its own pan / tilt.
- **Move** (`cinema/rig.js`): static; keyframes; a dolly (forward / back), a truck (sideways), a
  crane (up, still looking at what it looked at); an orbit round the point it looks at or what
  it follows; follow (behind) or track (alongside) with a lag. **Follows** picks what its
  position goes with, from the same list or **🎯 Pick…** and a click in the view (an object:
  orbit it); its offset (distance back, height, sideways) and lag. What it follows and what it
  looks at are separate: stand still and look at the helicopter; follow the jeep and look at the
  dragon; orbit the church and look at a soldier. In Edit world a green line links a camera to
  what it follows, a dashed yellow one to what it looks at. (Old cameras keep their *subject by
  kind* and *which one*.) **What is in the air** can be followed too (PLAN3 CV, cinema/followCam.js): a
  round seen in flight (the bullet cam's), a grenade, a 40 mm grenade, a rocket, an arrow, a
  soldier's drone, by kind (*Subject by kind*: bullet, grenade, gl, rocket, arrow, drone) or by id
  (`grenade:1`), each faced along its way so *follow* rides behind it.
- **Path** (Move: *path*, `cinema/path.js`): the camera travels a path drawn in the world. **✎ Draw
  path** (in Move), then each click in the view adds a point (over what you click, *new points* m
  up; in the air at the last point's height); drag a point (blue ball) to move it at its height,
  its white cone to raise or lower it; Del deletes the picked one; the points are also listed
  with x, height, z to type. The curve is a centripetal Catmull-Rom spline through the points
  (no loops where they bunch up), open or a **closed loop**, measured by arc length so a speed in
  m/s moves evenly along it however the points are spaced — or **timed per point** (a time at
  each point, the others from the speed, an easing to the next). At its end it stops, goes round
  again or goes back and forth (ping-pong). It looks along the path (its tangent, or *look ahead*
  m further on) unless its Aim looks at something (a path past the church, looking at the
  dragon); *banking* rolls it into the curves as a plane turning at that speed would. A camera
  can travel **another camera's path** (*Path: Cam A's*), spaced out on it by *start this far
  along* (m) or *start later* (s); a path can be **on** a moving thing (a ship, a helicopter, a
  car): its points are in that thing's frame and it moves and turns with it. In Edit world the
  path is drawn in blue, the camera where it is at the scrubbed time or the movie's playhead.
- **Keyframes**: scrub the timeline, frame the view, **◆ Set key here** (the view's position and
  aim, relative to the camera object, so moving it moves the whole path, and the focal length,
  focus, aperture and roll; with *Keys record the effects too* also the grain, bloom, exposure,
  white balance…). Each key has its easing to the next (linear, ease in / out / in-out, smooth,
  hold); positions follow a Catmull-Rom spline (or straight lines). **📷 Camera from view**,
  **⇢ View from camera**, **👁 Look through** (its picture with all its effects at the scrubbed
  time; Esc: back), **▶ Preview** (its move played).

**🎬 Movie** (the Scene's tools in the top bar): the timeline of the place you are in (saved with it as `movie`,
`cinema/timeline.js`). A place has **sequences** (named; ＋ new, ⧉ duplicate, ✎ rename, 🗑
delete; the one marked *plays* is what ▶ Play movie and Play use), each a track of camera
**clips** under a time ruler (seconds of the movie, and below them, in green, of the simulation
when it runs at another speed):

- drag a **camera** (the chips above the track) onto it to put a clip there, as long as the
  camera's move (or 4 s), double click a chip to put it at the playhead;
- drag a **clip** to move it, its **edges** to trim it (trimming its start keeps its picture
  where it was: it starts later in the camera's move); clips never lie on each other — a clip
  dropped or moved onto another goes into the nearest gap it fits. Everything **snaps** to the
  other clips' edges, the playhead and a grid that follows the zoom (Shift: no snapping);
- the cut is at the clip's start; a gap between clips is black. A clip's **badge** is how it
  comes in: a cut, a dissolve (from the clip right before it) or a fade through black (also out
  of and into a gap); the yellow bar under it is how long that takes;
- the **playhead** (click or drag the ruler, or type its time in movie or simulation seconds)
  shows which camera is on and how far into its move; that camera is drawn at that moment in
  Edit world, **👁 Look** looks through it (scrubbing follows), **▶ Preview** plays the sequence
  from there with the cuts and dissolves (the world stands still), **✂** cuts the clip there in
  two;
- **☰ List**: every clip with its exact times to type — its camera, start (s of movie, or s of
  simulation), length, from when in its camera's move, its transition and how long.

Per sequence: the world's speed while it plays, **cuts on** movie time or simulation time (the
clips cut when the simulation reaches their time, however fast it runs, for a cut that must land
on an event of the simulation), fades in and out, from the scene's start. **▶ Play movie**
switches to Play, hides the UI, runs the simulation and cuts between the cameras (Esc stops and
goes back); **⏺ Record** does the same and saves the picture as a video (WebM, MediaRecorder on
the canvas, 30 fps, no sound) when it ends or on Esc. A movie saved as a shot list (the first
version) opens as a sequence *Main* with its shots one after the other.

The picture's effects are post-processing (`render/cinePost.js`, three.js `EffectComposer`): the
frame as the view drew it (any path: plain, ambient occlusion, volumetric smoke, the flames
over it) through a depth-of-field gather blur (a depth pre-pass of the scene), `UnrealBloomPass`
(its bright pass replaced: on these display values only the near-white gives, by how far over
`CINE_BLOOM.threshold` it is, squared; three's own let a pixel's whole colour through over 0.78, and
the wide blur spread a misty sky, smoke in the rain or a lit ceiling into white ovals),
a motion blur that mixes in the frames before by the shutter angle, and a final shader for
exposure, white balance, grade, streaks, distortion, aberration, vignette, grain and the bars.
None of it runs unless a camera is looked through or a movie plays. The sums (field of view,
circle of confusion, exposure, white balance, grades, motion blur weight, easing, keyframes,
moves, paths, aiming and framing, the timeline) are pure modules in `src/cinema/` (`test/cinema.test.js`,
`test/cinemaAim.test.js`, `test/cinemaPath.test.js`, `test/cinemaTimeline.test.js`).

Limits: a dissolve fades from a still of the last picture (not two cameras rendered at once);
motion blur is an accumulation over frames (a smear behind what moves, not per-object vectors);
the fisheye is a wide perspective view bent round (up to 150°), not a true 180° fisheye; flames,
sparks and spray take the depth of field of what is behind them; a movie uses the cameras of the
place you are in; one track (no picture-in-picture, no clips on top of each other); framing on the
thirds leaves out the roll (a dutch angle moves the subject a little off its third); the aim
handle of a keyframed or following camera is its look target (its own keys aim it otherwise); a
camera in another object turns in the world when you let go of its handle (the world rebuilt); a
path attached to a moving thing follows its position and heading (not its pitch or roll), and
its points are edited where that thing stands in Edit world.

### The intro movie (src/intro/)

`?scenario=intro` (or **🎬 Movie › ▶ Play intro**, or the showcase card) plays the game's opening
as a film. **Esc** or the **Skip intro ▸▸** button skips it: straight to the beach and the start of
the game. `&beat=` starts at a beat (`dock`, `departure`, `night`, `pirates`, `kraken`, `wreck`,
`morning`; its own setup), `&beatAt=20` that many seconds into it (for stills:
src/intro/introPlayer.js `jump(beat, at)`; in the console `fire.intro.jump('kraken', 20)`).
**Not yet watched in the browser**: its shots are framed from numbers. The engine's own systems
play it, not a video. Its world is the Fantasy world with one
place more, **Wreck Point** (the intro's scene file, its place `wreck`): a small rocky islet out at sea south-west of
the isle (models/wreckCoast.js). Its south shore has a beach and a rock headland, and a reef of
rock stacks crosses its bay, with a ledge 1.5 m under the sea between them. The British cruiser is
left out of the frigate's place. The film has seven beats:

| beat | place | what happens |
|---|---|---|
| `dock` | the frigate at the quay | 18:24, the low sun behind her (the beat's own look: a stop brighter, warmed to 7400 K). It opens with a crane down across the quay at her. The unbuilt colossus place's stand-in (a grey slab by her stern) is hidden in the film. You (a townsman of 1781: a long coat, a waistcoat, breeches, stockings, a tricorne: operator/rig.js outfit `gentleman`) walk down from the road's gate. The captain stands at the brow's foot with his papers in hand (the shipyard's own figure, src/ship/shipyard.js). Seven lines in the dialogue box. You and four other passengers go up the brow (the yard's spots) and aft to the quarterdeck. The crew loose the sails (`crew.order('setAll')`) and the captain follows you aboard |
| `departure` | the same | A cut. She is off the quay at her anchorage with her topsails drawing, and a Pilot takes her out of the bay. The shots are a crane up from the quay, a chase astern, an orbit, and her quarterdeck with you at the rail |
| `night` | Wreck Point, 2.3 km out | A time-lapse. The sky's clock runs from 21:12 to 23:30, the wind comes round into the south and rises from 10 to 21 m/s, and the rain and the lightning set in. Lightning bolts are put over the sea near the ship (world events `lightning`: render/view.js draws them) |
| `pirates` | the same | A sail to windward at 1.9 km (a telephoto shot from our quarterdeck). After a cut she is on our weather beam at 240 m and both captains `engage`. Four broadsides follow, ours and hers (`broadside`: each gun of the side readied, laid for the range and fired down her side). After another cut she lies alongside and `captain.order('board')`, and the grapnels go over |
| `kraken` | the same | `spawnKraken` 150 m beyond the pirate and `K.attack(pirate, { approach: 'surface' })`. At `surfaced` the grapnels are cut, every fight stands down, our captain says "Cut the lines!" (the dialogue box) and `captain.order('flee', K.contact)`. It seizes her, snaps her masts and drags her under. The film's kraken does not flinch from shot |
| `wreck` | Wreck Point, the reef | Before dawn, battered (`batter`: hull 0.42, the mizzen gone, sails torn, 140 m³ of water), she is put 105 m off the reef and `captain.order('wreck', strike)`. Her keel strikes the ledge (src/ship/tactics.js stepGrounding: the blow, the breach, the men thrown down). Her fore and main masts go by the board (`dismast`), she lies over to port (`F.lean`), and black falls. Wide from off the reef's east end; the rain falls round the camera (render/rain.js), its streaks as long as a 1/50 s exposure |
| `morning` | the beach | 07:24 the next day, clear. Fade in on you lying on the dry sand 10 m up from the waterline. The wreck lies on the reef dismasted (three stumps), half full and over to port, among the crags of Wreck Point (sea stacks with ragged footprints and crowns, boulders in the wash: models/wreckCoast.js). The other places' box stand-ins are hidden; the isle shows as its green hill. You sit up, stand and look out at the wreck on the rocks. "Wreck Point. The game begins." You are handed the walk-through where you stand (in your own clothes: the place's `walkKit: 'civilian'`) |

**How it is built.** `IntroDirector` (src/intro/introMovie.js) plays the script
(the `film` of public/examples/scenes/intro/intro.scene.json, its code's hooks in src/intro/introScript.js: [the
script as data](#films-scripted-in-the-editor-the-film-pane-and-the-script-track-plan3-do)) over a *stage*: the places' simulations, the one that runs, their
origins, the weather, the captions, the lines and the hand-over. In node, src/intro/introStage.js
`runIntro()` builds each place with createSimulation and steps it at 1×. In the browser,
src/intro/introPlayer.js uses main.js's places (`activateZone`, the zones built as the movie gets
to them, the next built ahead in the background). The cinema director (src/cinema/director.js
`playScript`) takes the camera each frame. Our ship goes with the movie from place to place:
src/ship/frigateWorld.js `carryFrigate` takes her from the docks to Wreck Point at the night's cut.
The passengers are world agents the AI leaves alone (`actTask: 'intro'`), walked along spots in
the place's frame or her frame (aboard, her deck carries them). The orders come at set times, so
the film is the same each time (headless, Math.random is seeded for the run).

**Editing a beat** (the scene file's `film.beats`, in the editor's 🗂 film pane or the file itself; since PLAN3 HE
no film names a hook: every enter, step, cue and condition is a generic action, condition or spot below, the
intro's and the office raid's (cinema/vesselActions.js, cinema/worldActions.js) and the spell hall's (`spell`,
cinema/spellFilm.js); the older `{ hook: '<name>' }` form is still read for a film of one's own):

- `dur`, `fadeIn`, `fadeOut` and `black` set its length and its blacks. `until(I)` ends it early on
  an event (`I.since('grapnels') > 6`).
- `weather` is its weather as it starts; `step(I, dt, u)` changes it as it goes (the night's
  time-lapse).
- `enter(I)` is its setup. It must stand on its own, because `&beat=kraken` jumps there and Esc
  jumps to the end: `placeShip` (a ship put somewhere, heading and speed), `sailOn` (a Pilot for
  marks, all plain sail), `atSea`, `allAboard`, `standDown`, `batter`, `raiseKraken`.
- `cues` are `{ at: s or (I) => when, do(I) }`: `I.line({ who, name, text })`, `I.caption(text)`,
  `F.captain.order(...)`, `crew.order(...)`, `broadside(I, F, G)`, `I.walk(id, spots)`,
  `I.put(id, spot)`.
- `shots` are `{ at, cam, … , lens }`. The `cam` kinds:
  - `'static'` takes `pos` and `look`; `fix: true` stands it where `pos` is when the shot starts.
  - `'ship'` takes `pos` and `look` in a ship's frame: on our ship, or `on: 'pirates'`.
  - `'move'` goes `from` → `to` over `dur`; `lookTo` turns the look on as well.
  - The cinema rig's `'follow'`, `'track'` and `'orbit'` round a `subject` (`'ours'`, `'pirates'`,
    `'kraken'`, `'player'`…) with `radius`, `height`, `side`, `speed` and `lag`.
  - `lens` takes the film camera's params (models/camera.js): `focal`, `fstop`, `shake`,
    `grade`… The script's `look` gives a 2.39:1 frame, grain, a vignette and bloom.
- `holdPlace: true` holds the place's heat and air while the film plays there (at sea far off its grid, and on the reef: nothing burns there)
  (`sim.thermoHold`, src/sim/simulation.js; the ships, the sea and the kraken still step). The
  hand-over lets them go. While held nothing is put into the air (a wreck's steam, a car's exhaust:
  only its look is stepped), since it does not move to carry it off.
- Spots are `W([x, y, z])` in the place and `S([x, y, z])` aboard (x forward, y up from her
  waterline, z to port). The docks' spots are the shipyard's (`Y.spots`), so the opening follows
  the quay as it is built. The passengers and their clothes are in `CAST`.

**Cost** (node, 0.2 s steps, the camera far off, so no cloth; ms a step, all in: the place, the ships, the kraken, the director): the docks 30–34 (the frigate's place with the yard, the British cruiser left out; with it, the place alone is ~44–51: [the docks](world-and-places.md#the-docks-and-the-shipyard-the-fantasy-world)), the departure 24, the night 5–8, the pirates 8–9, the kraken 7–11, the wreck 5–10, the morning 5–11 (two runs). Wreck Point's own step is 29 ms with its heat and air running (100 × 20 × 84 m at 0.5 m, its ground a 1.5 m shell); held, ~4 ms. The whole film (about 5½ minutes) runs in ~25 s in node. In the browser, near the camera, a ship's cloth sails add ~10 ms: the pirate's sails are always flat panels (`F.clothOff`, src/ship/frigateWorld.js), so only our ship's are cloth.

**Limits** ([known limits](#known-limits)): seen in the browser headless (stills of
the dock, the kraken, the wreck and the morning), not played through at speed, and the full figures
never load headless (the stand-ins). Her shot holes are not drawn on a ship at sea.
There is no sound of its own (the world's: the guns, the sea). The dialogue box shows
the lines and no one speaks them. The passengers walk straight lines between their spots, through
what is in the way. The cuts hide the warping off the quay and the closing of the range (the ships
are put there). The broadsides are the film's (readied and fired on their cues), and the captains'
own fire comes on top. A lightning bolt is drawn but strikes nothing. Wreck Point is a separate
islet, so from the beach the isle is only its distant stand-in. Your figure in the walk-through is
the walk's own, not the film's.

### The office raid: the second film

(src/office/; PLAN3 CG.) `?scenario=officeMovie`, or **🎬 Movie › ▶ Play the office raid**. Played
by the intro's player (src/intro/introPlayer.js, which takes a film: director, script, sound); **Esc**
skips to the end (you walk from the lab). ~4 min 45 s in seven beats: the motorway (a van with
soldiers in rain at dusk, its wipers going, spray off the wheels), the arrival at the office, the call
for the helicopter, the roof (a team fast-ropes on, goes over the edge and in through the windows:
one breaker, one swing), upstairs (a gunfight and hand-to-hand), the car park (the cameras' power cut,
a laser-marked gunner, the C4 on the lab's steel door) and the lab (a man thrown over a desk,
glassware and screens broken, gas in through the ceiling vents: masks on or choking, a flare for help).

- **The world** (its scene file, public/examples/scenes/officeMovie/): two places: the motorway (400 × 40 m, 0.5 m voxels: dual
  carriageway, median, masts with sodium lanterns, a gantry, oncoming cars) and the office (56 × 48 m,
  0.25 m: models/officeBlock.js, a two-storey block with a lab wing, a security room, a server room,
  37 tempered windows, six cameras and two cabinets, nine guards). The lab's things are furniture
  bodies (models/furniturePieces.js: flasks, beakers, reagent bottles that spill, monitors that crack,
  benches, a chemicals shelf). The office's finishes are drawn over its voxels (render/officeDress.js:
  precast facade panels, reveals, the roof's membrane and plant room, plaster, ceilings with light
  panels on the power, floors, door frames: tiles that go with their voxels).
- **The director** (officeMovie.js; the beats and shots in public/examples/scenes/officeMovie/officeMovie.scene.json's
  `film`, their code officeScript.js `OFFICE_HOOKS`; a security camera's shot is `{ cctv: 'Car park' }`): the cast are the world's
  own soldiers and guards taken into the film; the systems do what they do (the driver, the pilot and
  the fast-rope, the rappel, the C4, the masks, the gas in the air grid); the film orders the rounds,
  blows and throws, the glass, the power cut, the laser mark, the flare, the blocked way.
  Security-camera shots are black and white with grain and a barrel lens.
- **Jumps** (in the console): `fire.intro.jump('roof', 'breaker')` lands on a beat's moment by a shot's
  key or seconds; `fire.intro.playTo('swing')` plays on to it; `{ still: true }` holds till
  `fire.intro.resume()`. The player holds the film and the world after a jump and on a change of place
  till the scene is in (src/intro/filmHold.js: at most 25 s on a move, 120 s on a jump).
- officeStage.js runs it headless (test/officeMovie.test.js, test/officeJump.test.js).

### Films scripted in the editor: the film pane and the script track (PLAN3 DO)

A film's script is data, in its scene file, beside the camera clips: a **script track** of beats
(parts of the film, each its length) whose **cues** come at a time or on an event or a condition and
do **actions**. The same format is a place's movie script (`movie.sequences[i].script`: played with the
sequence's clips by ▶ Play movie) and a whole film of places (`scene.film`: the intro, the office raid,
played by their directors). src/cinema/filmScript.js has the format and the sums, without three.js:

```json
"script": { "beats": [ { "id": "open", "title": "The opening", "dur": 12, "fadeIn": 1, "look": { "grade": "Black & white" },
  "cues": [ { "at": 1, "do": [ { "act": "caption", "text": "Dawn" } ] },
            { "at": { "event": "explosion", "match": { "name": "charge" } }, "do": [ { "act": "say", "who": "Bob", "name": "Bob", "text": "Down!" } ] },
            { "at": { "after": "boom", "wait": 0.5 }, "do": [ { "act": "run", "who": "Bob", "to": [[4, 0, 2]] }, { "act": "flag", "name": "ran" } ] } ] } ] }
```

- **When** (a cue's `at`): seconds into its beat; `{ after: '<mark>', wait }` (a mark of the film's:
  `{ act: 'mark' }`, the beats' own `beat:<id>`, a film's event marks); `{ event, match, count }` (the
  world's events since the beat began, the Story's EVENTS: an agent down, an explosion, a door opened,
  a vehicle boarded…); `{ flag, is }`; `{ arrived: '<who>' }`; `{ all | any | not }`; `{ hook }` (a
  film's code). A beat's `until` takes the same and ends it early.
- **Actions**: `say` (a line in the dialogue box; text null clears it), `caption`, `walk` / `run`
  (along points), `put` (stand at, an animation, facing), `board` / `leave` a vehicle (by its film
  name, its name or `car 1`), `fire` (real rounds at a point or a man), `play` (a clip for a while),
  `spawn` / `remove` (the 📦 Objects library, as the Story's actions), `effect` (explosion, fire, spell),
  `weather` (any of the weather's fields), `time` (the time of day), `sound` / `music` (audio/cues.js
  CUE_SOUNDS through the soundtrack's sink), `wait` (until a condition, then actions), `later` (after s),
  `flag`, `mark`, `hook` (a film's code by name, with its arguments). The generic ones (PLAN3 HE):
  `pose` (a cast member's animation), `kill`, `strike` (a blow at a man, `move`, `power`, `damage`),
  `vessel` (a ship placed aboard or beside another, `heading`, `speed`; sailed; her crew drilled; ordered:
  a captain's order, a broadside, stand down), `damage` (refit, batter, dismast, lean), `creature`
  (the kraken raised at a vessel), `effect` kind `lightning` (`near`, `off`), `rig` (a car's or a ship's
  rig control set, a signal sent), `spell` (the spell hall's: `op` reset (the hall put back), prep (what a
  spell's rule sets up), cast, then (its second act: `then` throw, toss or a pass-through act), handOver
  (`at` [x, z] on the hall's floor, `yaw`); `spell` the skill tree's node); the condition
  `{ vessel, is: aground | wrecked | sunk | boarded }`.
  The vessel ones are src/cinema/vesselActions.js, registered on cinema/filmScript.js
  (`registerFilmActions`).
- **Spots** (a point as data, where a walk, a put, a shot's `pos`, `look` or `at` take one):
  `{ spot: 'aboard', vessel, at }` (a point in a ship's frame), `{ spot: 'near', of }` (a cast member,
  a named point, a vehicle), `{ spot: 'car', of }`, `{ spot: 'between', of: [a, b] }`; `set` (fixes
  some axes), `add` (an offset) and `or` (the fallback point or spot when the subject is gone).
- **The player**: one step for all (filmScript.js `stepBeat`: each cue once when it is due, the beat's
  own step, the timers, the waits), used by the intro's and the office's directors and by
  src/cinema/scriptPlayer.js `ScriptPlayer`, which plays a sequence's script on the place's running
  world while the director (cinema/director.js `playMovie`) cuts the clips: the agents an action names
  are taken by name (or id) and held from their AI (`actTask: 'film'`) till the end, walked straight
  along their points; the lines and captions go to the cinema bar.
- **A look** (src/cinema/filmLook.js; PLAN3 EL's drawn styles plug in here): the film's
  (`film.look`), a sequence's and a clip's `look`, `{ grade: 'Black & white', grain: 0.4, … }` (a
  camera's params; the camera's grades are the dropdowns' names), each over the one before and over
  the camera's own; at a cut the new look comes with the picture (a dissolve blends both).

**The films are files now.** The intro's and the office raid's beats, cues and shots are in
public/examples/scenes/intro/intro.scene.json and public/examples/scenes/officeMovie/officeMovie.scene.json (`scene.film`), all of
them data since PLAN3 HE (src/intro and src/office deleted; the generic actions above); the spell hall's film is
made from the skill tree (cinema/spellFilm.js), its acts the `spell` action (FEAT-205, 2026-12-22: SPELL_HOOKS
went). The lines, captions, marks, timings, fades, weathers, looks and the shots are plain data. `introScript(film)` / `officeScript(film)` (cinema/filmScript.js `hydrateFilm`) turn a file's film
into what the director plays; main.js plays the scene's own `film` when it has one (an edited and
saved scene plays its edit), else the shipped file's. `node scripts/scenes.mjs export` keeps a file's
`film` as the file has it (the rest of the scene still comes from src/scenarios.js); `check` compares
the rest. Converted by a one-off script from the coded films and checked in node against their runs
before the conversion: the intro whole (317 s: every mark at its time, every 5 s the cast's positions
and the camera) and the office raid to its upstairs beat (118.6 s) were the same to the hundredth, its
later beats too (each jumped to and played on for 12–30 s);
test/filmScript.test.js plays both from their files against those runs (test/fixtures/filmScriptRef.json).

**The film pane** (src/editor/filmPane.js; **🎬 Movie › 🗂 Film pane**): on the left, a tree as the
showcase's and the help's pane (its search and marks: src/ui/navPane.js `searchWords`, `markWords`),
in four sections that fold (remembered in this browser): the **sequences** and their clips, the
**cameras** (👁 look through, ✎ draw its path in the view, ◆ a key at the playhead from the view), the
**script** of the sequence shown (its beats, their cues and what they do), and in a film's scene **the
film** (its beats, cues and shots). A click moves the playhead there (a clip: looked through; a cue:
its time; a beat: its start; a film's beat or shot: the film played from there,
`fire.intro.jump`). Drag an entry onto another of its list to reorder (clips: laid end to end in the
new order from where the first began; beats and cues: their order). Below the tree, the **form** of
what was picked: a beat's title, id, length, fades, look; a cue's *when* (a time, after a mark, an
event, a flag, someone there) and its actions, each a kind and its fields (points as `x, y, z; …`),
moved up and down, deleted, added. With nothing picked: the sequence's look. **＋ Shot from view**: a
new camera standing where the view is (Move: keyframes, its key there), a clip of it at the playhead;
**＋ Beat**, **＋ Cue** (at the playhead).

**The script lane** (editor/cinemaPanel.js `scriptLane`): under the clips, the beats as bands and
their cues as diamonds (◆ at their time; ⚡ at their beat's start, a cue on an event or a condition).
Drag a ◆ to move it in time (into another beat too: filmScript.js `moveCue`); a click opens its form
in the pane. Each clip's row has its look, the sequence's options the sequence's.

Limits: the agents of a place's script walk straight lines (through what is in the way); a ScriptPlayer
does not rewind (it plays with ▶ Play movie, not under the Edit world's scrubbed playhead); a film's
beats played from the pane start the film there (its setup), not a scrub of the running world; the
film pane edits a film's beats and cues but not its shots (they stay in the file); no film keeps any of its
working in hooks any more (PLAN3 HE: the intro's and the office raid's; 2026-12-22 the spell hall's). The films are one path: src/cinema/films.js `filmOf(scene)`
(the film's kind by its flags or its hooks: intro, office, spell hall; its script, its director, its end
title) for main.js, and src/cinema/filmStage.js `makeFilmStage` / `runFilm` for the headless stages
(introStage.js and officeStage.js are thin over it; test/filmGolden.test.js holds all 14 beats to their
recordings from before the change).

### Film looks, drawn styles and lens effects (PLAN3 EL)

A film, a sequence, a clip or a film's beat has a **look** (`cinema/filmLook.js`): params laid over its
camera's (`models/camera.js`), by name from the dropdowns (the film pane's sequence and beat forms,
each clip row of the 🎬 Movie panel; grouped: the grades and film stocks, photographic, drawn,
technique, lens) or written in the scene file (`look: 'Manga'`, `look: { style: 'manga', impact: 1,
title: 'Chapter 1' }`). The clip's is over the sequence's, the sequence's over the film's; a beat's
look and a shot's lens over the film's in a scripted film (`intro/introMovie.js`). Chosen by name
over the look there, what the old name set goes and what was set by hand stays (`chooseLook`). The
names and their params: `cinema/filmStyles.js` `LOOKS`; the passes: `render/filmStylePass.js`, run by
`render/cinePost.js` after the camera's own grade.

- **Grades and film stocks** (`cinema/look.js` `GRADES`, in the final pass): the camera's (neutral,
  warm, cool, teal & orange, bleach bypass, black & white, vintage, day for night, night vision,
  thermal) and Kodachrome, Technicolor two-strip, sepia, cyanotype, infrared, noir (crushed blacks),
  red kept (one hue in a black-and-white picture), cross-processed — a channel mixer (`mixer`), a
  duotone over the black and white (`duo`) and a kept hue (`keep`) beside lift / gamma / gain.
- **Photographic** (a style pass each): old film (gate weave, flicker, scratches living a few frames,
  dust), silent film, film noir, VHS (the colour smeared sideways and late, line jitter, scan lines,
  the tracking band, the head switch), CCTV (few lines, green-grey, a rolling bar), heat haze (the
  picture shimmering more far off, by the depth).
- **Drawn styles** (non-photorealistic, a style pass each): ink outlines from the depth's steps, the
  normals' creases (rebuilt from the depth) and the colour's edges; manga (white, screentone dots for
  the shade, solid black; speed lines from where the camera heads when it moves fast; an impact
  frame: `impact: 1` black ink on white, `-1` white on black), anime (cel bands keeping the hue, a
  soft sky), comic book (flat colour, halftone dots at the printer's angles, heavy lines, the panel's
  gutter), pencil sketch (two layers of hatching by the darkness), charcoal (toned paper, rubbed along
  the grain), ink and wash (sumi-e: washes bleeding into rice paper, brush lines), watercolour (soft
  bleeding colour, wet edges, granulation, paper), oil paint (a Kuwahara filter, canvas, relief),
  pixel art (180 lines, five levels a channel, ordered dithering, dark outlines), blueprint, toon.
  The cel shading is the post pass's bands (no material switch: every material, the voxels' and the
  figures' too, gets it at once).
- **Techniques**: letterbox and aspect (`letterbox`), tilt-shift (a sharp band, blurred above and
  below, the colour richer), a **freeze frame** (`freeze: true`: the shot's first picture held, the
  rest of the chain skipped), **slow motion and speed ramps** (`worldSpeed: 0.25` or `[from, to]` over
  the clip: the world's time scale while a movie plays), a **dolly zoom** (`dollyZoom: 1`: the focal
  length follows the distance to what the camera looks at, from the shot's first; a camera that
  dollies), a **rack focus** (`rack: [from m, to m, over s, after s]`, even in the reciprocal of the
  distance as a focus ring turns), **wipes and irises** (a clip's transition: `wipe`, `iris`, beside
  cut, dissolve and fade; the picture before mixed by shape), a **split screen** and a **picture in
  picture** (`split` / `pip`: another camera's name, or '' for the first other one: its picture drawn
  plainly into a target at the tier's resolution), **titles and subtitles** (`title`, `subtitle`:
  words over the picture; the forms have their fields).
- **The lens** (PLAN3 EL): **lens flare** (`flare` 0..1, `flareKind` spherical or anamorphic —
  the anamorphic lens's by default) from the sun and the light rig's lit lights (`render/lightRig.js`
  slots), the brightest first (`flareLights`: a lamp by its intensity over its distance squared, the
  sun by its height); each seen or not by a tiny pass (16 taps round it into an 8×1 target: the
  depth there farther than the light, and for the sun the sky there bright, so clouds and walls hide
  it; on the low tiers by the brightness alone), then its glow, a six-blade starburst or the long
  blue streak, the ghosts along the line through the middle (`GHOSTS`) and the halo. **Motion blur by
  the shutter**: on high and ultra each pixel smeared along the way the camera moved it (its depth
  back into the world and into the frame before, as long as the shutter is open: `shutter / 360 /
  fps` over the frame time; what moves with the camera, the car a tracking shot follows,
  matches the frame before where it was on the screen and is kept sharp; `VelocityBlurPass`), on medium and low the frames before (the history),
  `motionBlur` on the camera or the look to choose. **Depth of field by the aperture**: the camera's
  gather, its samples by the tier.

**In Play** the game menu's Graphics has a **look** (the photographic, drawn and lens ones; not the
techniques), **lens flare**, **motion blur** and **depth of field** (focused on what is in the middle
of the view): `ui/settings.js` `graphics.look / flare / motionBlur / dof`, drawn over your view after
the frame (`Director.renderPlay`, `render/view.js`) with a neutral camera under the look.

**Cost per tier** (`render/quality.js` `TIER_SECTIONS.filmLooks` = `FILM_LOOK_TIERS`): the style
passes on every tier; the depth pre-pass for outlines, haze and the sky from medium up (below, the
outlines from the colour only); × the samples of the blurs (watercolour, oil, tilt-shift, VHS):
1.5, 1, 0.75, 0.5, 0.35; the depth of field 64, 48, 32, 16, 0 samples; the motion blur velocity
(16, 10 samples), velocity, history, history, off; the flare from 8, 6, 4, 2, 1 lights with 8, 7, 5,
4, 3 ghosts, occluded by the depth from medium up; the split screen's picture at 0.75, 0.5, 0.5,
0.35 of the screen, none on lowest. Measured (the post's own time a frame, GPU-synced; headless
Chrome on the laptop's GPU, 1280×720 at each tier's resolution; the suvTrack movie):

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

Limits: the flare's lights are the rig's point and spot lights and the sun (not the glowing
emissive materials); the velocity blur is the camera's motion only (what moves in the world is
smeared by the history: in full on medium and low, at half beside the velocity blur on high and ultra); the split screen's other
picture is drawn plainly (no post, no volumetrics); the speed lines are the camera's motion, not a
subject's; the cel look is a post pass, not a material switch.

## Drawn tracks: patrols, rounds, routes, a film of a route

With an object selected that moves by a drawn track, its folder in the properties draws it in the
view (✎ Draw path / area; click the ground; drag the points; Del deletes the picked one):

- a squad, a guard post, a camp patrol: its **patrol** path (pause, look, stance, pace per
  waypoint; **hold till** an hour by the sky's clock, −1 for none; a **halt**: the others in a
  ring round the leader, facing out: ai/patrol.js, *River patrols* in
  [people-and-ai.md](people-and-ai.md#river-patrols-day-trips-a-patrol-dog-a-boat-on-patrol)) and
  area;
- a **dragon**: its round (at each stop: rest, climb, sniff, fly and land, fight) and the area it
  roams over (it circles that and lands inside it);
- a **vehicle** (car, jeep, the SUV, the tank, the rocket truck): its **route**, the speed to each
  waypoint, drift through it, or straight at it whatever is in the way; a driver is put in it, and
  in Play it drives round. **🎬 Film this route**: a tracking camera following it round (behind and
  above, easing round the bends), cut-away cameras by the route (outside the bends where it drifts,
  and every few waypoints) whose picture it is while the vehicle passes them, and a sequence of two
  laps on the movie (🎬 Movie › ▶ Play movie). The test track's SUV and the armour range's second
  tank come filmed;
- a **boat** (rowing boat, motor boat, canoe, sailing dinghy): its route the same way (`lap`), its
  patrol (sim/boatPatrol.js): its helmsman takes it round and back to its berth.

◇ Patrols shows every one of them in the view (in Play: as the world has them).

## Using it

- **Scenario**: a smithy at 4 cm voxels (a smith forging a sword that is a body of steel voxels moving with his tongs: heated point first in a fire of real charcoal voxels he blows up with the bellows through the air model – E at the lever to work it yourself –, hammered on the anvil (physics-driven blows: the anvil's ring, the hot blade's dull thud), quenched in a trough of water voxels that boils off as steam, its hardness from each voxel's cooling, then onto the rack of his shop corner; `?scenario=metalBars`), a wind-driven grass fire, a forest fire in fog, gas cylinders in a bonfire,
  what a car's fuel tank does in a fire, a gas pipe bursting in an office corridor with sprinklers (the headquarters of the military base),
  the **Fantasy world** (`?scenario=fantasy`, src/fantasyWorld.js, models/fantasyIsland.js): the dragon isle in a sea of its
  own, one land of several places: the dragon island (hills, a canal, a pond, a gothic church under construction, a campfire,
  a house, the volcano, the waterfall with its walkway, river and mill, the dragons) with the catacombs of limestone and
  stacked bones under the church (torches, guards), the harbour village where you arrive (its landing stage, a boat
  round the coast) with the smithy off its square, a castle on a hill (models/castle.js: curtain walls, towers, a
  gatehouse with a portcullis and gates, the keep, a timber hall and stables) and below it the forest fire in fog in the
  valley between the castle hill and the ridge on the south coast; roads join them (signposts: E), the ground between
  the places drawn from the same height function as their voxels;
  an aircraft carrier with a flyable jet, a server room below deck and a gas line bursting in its main passageway (sprinklers; a rack of gas cylinders in the store room off it),
  its lower decks below the waterline (a fuel line bursts against the hull, the sea pours in, the ship settles and lists),
  in an island group (an islet with a campfire, the military base on the camp island), and a
  spaceship in orbit above them, and the lake house (tea on the veranda by its lake, its garden
  with the washing line and the barbecue, a meadow with a wind-driven grass fire, and beside it
  oak, willow and pine in a grass fire) and the street
  beside it (a car fire next to a house, a garden on a dry day), all places of
  the carrier's world, and a house fire in the rain.
  (Old links to scenes that are now places of a world, `?scenario=laundry`, `teaGarden`,
  `winterTea` (the lake frozen), `grassFire`, `threeTrees`, `carHouse` and `neighbourhood` (the carrier's), `catacombs`
  and `foggyForest` (the Fantasy world's), open it at the place.)
- **Simulation**: pause and time scale. The HUD shows the speed actually reached; big
  scenes run slower than real time on slow machines.
- **Weather**: air temperature, humidity, wind speed and direction, rain and fog. All of
  these can be changed while the fire burns.
- **View**: realistic or thermal-camera mode, flames, smoke, steam, fire light, and a
  section cut to look inside objects (for example heat soaking into a wall).
  - *Heat colours* (realistic view, `src/render/heatColor.js`): every solid is coloured by its
    own temperature. Above about 500 °C it glows (dull red, cherry, orange, yellow, white), as
    strongly as its emissivity: bright aluminium and copper glow far less than oxidised steel or
    stone at the same temperature, and an oxide layer makes a metal glow more. The hottest a
    surface has been leaves a lasting tint: steel takes its temper colours (straw ~220 °C,
    bronze ~250, purple ~280, blue ~300, grey ~330, then black scale), copper tarnishes through
    rose, violet and blue to dark oxide, aluminium goes matte, wood, paper and cloth brown before
    they char, sandstone and limestone redden. The glow goes when it cools; the tint stays (it
    moves, falls and lands with the voxel). On the metal bars the colours spread out from the
    burner as the heat is conducted along them, and the steel glows over the flame.
  - *Surfaces*: **voxels** (exactly what is simulated) or **smooth**, a surface-nets mesh of
    the voxel field, rebuilt chunk by chunk as things burn, melt and collapse.
  - *Relief*: some surfaces are more than a colour per voxel.
    - **Bedrock** (the rough quarried rock of the catacomb ceilings and bare walls: strata,
      cracks, pick marks, soot) and the **quarry floor** (pale sand and gravel) are drawn the
      same way.
    - **Limestone** (render/patterns.js) is drawn as dressed blocks with mortar joints, chipped
      arrises and carved inscriptions, from a colour map and a height map painted on a canvas
      and mapped in world space over the whole wall. The height has real depth in the shader:
      parallax occlusion mapping marches the view ray into the stone (joints and letters sit
      in it and shift with the angle), and normals from the height field let the torches,
      the lamp and the fire light the relief correctly.
    - **Ossuary walls** (render/ossuary.js) are built of bones, as real geometry, laid out as
      in the catacombs of Paris: a facade of long bones stacked end-on, so tightly that only
      their ends show (ball heads, double knuckles, broken shafts, knobbly ends; every size,
      each a little in or out and tilted, brown with age), crossed by bands of skulls and
      crowned with a row of skulls along the top, many turned to show the back of the cranium;
      round pillars of bones ("tonneaux") laid the same way; crosses and hearts of skulls set into the bone face; engraved
      stone tablets in the wall (ossuary origins, Latin verses), some on white-washed
      pedestals; loose bones heaped on top. Lit
      and shadowed like any object. Each bone sits on the voxel face it belongs to: blast the
      wall and they go with it, char it and they blacken. Up close the bone surface has pores,
      pits and stains (procedural bump and colour in the shader). They are drawn in 4 m chunks,
      only near you and in view. The black guide line runs along the ceiling.
    - **Wall torches** are objects (an iron bracket, a wooden handle, a pitch-soaked head and
      a flickering flame) over the hidden voxels that simulate them.
    - The surface colour still darkens with soot and charring, gets wet and glows with heat.
    - **Doors** (render/doors.js) are drawn as doors over their simulated voxels, by what they
      are made of: plank doors with wrought-iron straps, rivets, strap hinges and a ring pull;
      office doors with a vision panel and lever handles; a ship's watertight steel doors with
      a stiffening frame and dog levers; framed glass doors. They swing open on their hinges,
      darken as they char, lose their glass when it breaks, and give way to the voxels once
      mostly burnt or blown away.
    - **The jet** (render/jetMesh.js; since PLAN3 GX drawn from its library file vehicles/air/jet-detailed and moved by
      jet.rig.json, FEAT-200) is a twin-engine fighter in the manner of the MiG-29/35
      "Fulcrum": pointed nose with a darker radome, bubble canopy, flat centre body between
      widely spaced nacelles, wedge intakes under the wing-root extensions, swept wings,
      all-moving tailplanes, twin fins on the nacelles, two nozzles, rockets on pylons. Parked
      on deck it is drawn over its (hidden) voxels; flying, it is the same model.
    - **The carrier deck** has a non-skid deck with tyre marks, painted lines, two catapult
      tracks, arresting wires, safety nets along the edges and its hull number; the island
      stands to starboard as on a Nimitz-class carrier, stepped, with the bridge, the flight
      control tier, a lattice mast and turning radars (drawn-only "props", render/props.js).
    - **The gothic church** on the island (models/church.js, render/church.js) is still being
      built. Finished: the nave (three rib-vaulted bays), the north transept arm and the
      polygonal apse, in dressed ashlar (the limestone blocks without inscriptions) under a
      slate roof, with buttresses and pinnacles, a carved west portal, pews, an altar and an
      inlaid marble rosette in the crossing ("LVX IN TENEBRIS LVCET..."). Its windows have bar
      tracery (two lancets and a quatrefoil, single lancets, a rose of twelve petals) and
      stained glass painted on a canvas: blue grounds, ruby medallions, borders, leading, iron
      saddle bars. From inside the glass glows, from outside it is dark and glossy. The glass
      casts the sun's shadow, so the sun only comes in coloured: every light of a window
      facing the sun is projected along the sunlight onto the floor and the walls behind
      (clipped to the room, the openings left out), with faint shafts of light in the air. The
      island's sun (`view.sun` of a scene or zone) is set so that the light through the south
      windows falls on the rosette. Still under construction: the tower and the south arm.
      Their masonry stops at stepped, ragged tops and their inner structure is complete and in
      view: the tower's timber frame, floors, bell and spire skeleton (with the topping-out
      fir), the south arm's roof trusses, iron tie rods and straps, the wooden centering for
      its vault ribs, and the iron armatures of windows still waiting for their glass. Pole
      scaffolding with putlogs, plank decks on every other lift and ladders stands round both,
      and a treadwheel crane lifts a block to the top of the tower. The south arm is boarded
      off from the crossing. Timber, boards, glass, pews and the altar are hidden voxels: a part
      chars with them and disappears once most of them have burnt, shattered or been blown
      away (burnt timber leaves its remains as voxels; broken glass lets the plain sun in).
  - *Ambient occlusion* (GTAO, View folder): crevices, corners and the gaps between bones get
    less light. *Torch & lamp shadows*: the two nearest wall torches and the helmet lamp cast
    shadows (underground only the objects, not the voxel walls, go into their shadow maps).
  - *Smoke & flames*: **particles** (fast) or **volumetric**: ray-marched in a shader through
    3D textures of the air grid, with absorption, self-shadowing, fire-lit smoke and
    emissive flames, clipped by the scene depth. *Volume quality* sets the number of
    ray-march steps.
- **Fire start**: every fire start (and a pending gas-pipe burst) is shown with a marker.
  *Choose where it starts* switches to the *Set fire start* tool: click the spot (Shift+click
  adds more) and the scene restarts with the fire there. You can return to the scenario's own
  start, or start without any fire (the tool then switches to the lighter, so you can set it
  alight yourself whenever you like).
- **Walk-in start**: a green marker with an arrow shows where *Walk through as a firefighter*
  puts you and which way you face. *Set the walk-in start* moves it: click a spot, and you
  will face the way the camera looks.
- **Tools** (click on a model; dragging still orbits the camera):
  - *Inspect*: material, core and surface temperature, fuel left, moisture, state (also of
    what is drawn over hidden voxels: scans, trees, grass; a garment on a washing line as a
    whole – see *Laundry on the line*).
  - *Set fire start* / *Set walk-in start* / *Place new object*: see above and below.
  - *Ignite*: a lighter.
  - *Fire torch*: hold the left mouse button to play a flame on a spot.
  - *Hand grenade*: lobbed to the clicked spot, goes off after 2.5 s. The blast throws light
    parts as debris, breaks windows, bursts gas pipes in range and its flash ignites what is
    close.
  - *Open / close door*: doors can be opened and closed.
  - *Remove oxygen*: floods the enclosed space you click with inert gas. If the space is open
    to the outside, the gas leaks away.
  - *Water bucket*: cools, wets and puts out the fire, making steam.
  - *Fire extinguisher*: hold the left mouse button to spray where you point; right-drag
    rotates the view meanwhile. Choose water, AFFF foam, CO2 or dry powder (ABC). Each has
    a realistic capacity, discharge rate and reach, and a refill button.
- **Scene objects**: every object's parameters, position, rotation and "burning at start"
  can be edited, objects can be added and removed, and the world size and voxel size
  can be changed. To add one, choose its type under *Add object*, press *Add: click the scene
  to place it* and click where it should go (on the ground, a deck or a roof). Edits restart
  the simulation. Scenes can be exported and imported as JSON.

**Deep links** open a scene directly: `?scenario=catacombs` (an example's key: its scene file, public/examples/scenes/; a variant opens its world at its place, PLAN3 HE),
`&zone=…` (a zone of it), `&walk=1` (in the walk-through), `&at=x,y,z,yaw,pitch` (standing
there, degrees), `&lamp=0` (helmet lamp off), `&freeze=1` (paused), `&shot=1` (only the 3D
view, for screenshots), `&wind=12&winddir=90&rain=8&fog=0.3` (the weather: m/s, degrees,
mm/h, 0–1), `&storm=1` (a gale with rain), `&time=21:30&day=240` (or `&date=2026-08-28`),
`&clock=running&timeSpeed=60`, `&lat=51.5` (the sky's clock), `&riot=60` (a riot of 60 in the city once it is there: src/city/riot.js), `&erupt=1` (the island volcano erupts straight
away). For example `?scenario=fantasy&zone=island&wind=8&erupt=1`.

**F2** (F1 before PLAN3 DN; rebindable, action `info`) shows or hides the information pane (the
scene, its description and the figures); it is hidden at the start. **F1** opens the help (*Help*
below). In a scene of several zones (the carrier), *Scene objects › Zone*
takes you to any of them and lists its objects.

## The game menu (Play)

In Play the editor's panel is not shown: the game has its own menu (ui/gameMenu.js), opened with
Esc, a gamepad's Start, or the ☰ button. It pauses the walk and offers:

- **Play**: start / resume, walk in, save, load, the scene, leave the walk, quit to the scene list,
  and the editor's panel for those who want all the scene's settings.
- **Saves**: ten slots (Quick save, Autosave, Slot 1–8), each with its scene, place, time played,
  size and when; save here, load, delete. See *Saved games* below.
- **Graphics**: quality (auto steps it down when frames are slow), render scale, shadows, detail
  (the LOD bias), the grass's fine blades (0: off), field of view, view distance.
- **Sound**: master, effects (impacts, shots, steps), ambience (wind, rain, fire, leaves).
- **Controls**: look sensitivity, invert, the gamepad's look speed, analogue driving (on / off)
  and the sticks' dead zone, **View** (first person: your arms and weapon; third person: your whole
  figure over the shoulder; the same weapon handling, gear and use either way: walk/viewMode.js;
  H or F6 in play switches it and keeps it), and every action's two keys (or mouse buttons) and its gamepad
  button (quick save **F5**, quick load **F9** and the profiler **F3** among them). Click one and
  press the new key; a key another action had is swapped onto it. Back to the defaults at the bottom.
- **Access**: the language (English, Nederlands; the browser's, at first), subtitles and their
  size, the colours (normal, or safe for red–green or blue–yellow colour blindness: the Okabe–Ito
  colours, swatches shown), the interface's size (75–175 %), less shake and flashing.
- **Scenes**: every scene, to open one (Quit to the scene list).

Settings are kept in the browser (localStorage) and applied at once. Rebound keys are translated
into the codes the game listens for before anything else sees them (ui/input.js), so every part
of the game takes them. The gamepad (standard mapping): the left stick walks, the right looks,
its buttons press the actions bound to them, and in the menu the d-pad and stick move, A presses,
B goes back. The sticks are analogue (ui/analog.js: the walk's held keys carry how far each is
held): the left stick part way walks slower; in a car, a bike, a boat, a helicopter or a jet the
right trigger is the throttle and the left the brake / reverse, each as far as it is pulled, and
the stick steers as far as it is pushed (walk/carDrive.js, boatRow.js, heliFlight.js, flight.js read
`keyLevel`). The game is held while its menu is open in the walk.

The words of the menu, the saves, the loading screen, the subtitles and the profiler come from a
string table (ui/i18n.js: `t(key, vars)`, English and Dutch, every action named in both; a test
keeps the tables complete).

### Saved games

**F5** saves to the quick slot, **F9** loads it; the menu's *Saves* tab has the slots; an autosave
is made as you arrive in another place (at most every two minutes). What is saved (sim/snapshot.js)
is the whole game as it is: the place's simulation (every voxel's fields: temperature, fuel,
moisture, char, flags...; the air; the fire; the agents, the squads and their AI; the cars, boats
and ships; the rigid bodies; the weather), you (the walk: where, your health, your kit, the tool in
hand), the story's run, the clock and Math.random's state (sim/rng.js: the game's random numbers
are seeded, so a game loaded plays on as it would have). It is written as a graph (each object
once, shared references and cycles kept) of JSON nodes with every typed array's buffer as raw
bytes after them, gzipped (CompressionStream), and kept in IndexedDB (ui/saveStore.js, database
`fireSim`). Loading builds the same scene afresh (its description is in the save, edits and all),
goes to the place, walks in if you were walking, and writes the saved graph over the fresh one in
place (objects at the same place in both kept, their meshes and callbacks with them; new ones made
of their class); a car, boat or helicopter you were in is boarded again. In node a save, load and
run on is the same to the bit as a run never saved (test/saveGame.test.js). What it cannot keep:
[known limits](#known-limits).

The loading screen (ui/loading.js) is over the page from the start till the first scene is built,
the materials are baked and the scene has settled, and again while a scene is opened from the menu
or a game loaded: what is being done, and a bar. Settled (main.js settleScene, render/sceneReady.js):
the world's surface meshed and every shader program drawn so far compiled (in the background,
render/asyncCompile.js: the frames go on behind the screen, the world and the intro held), and the
full figures for at most 20 s of it; 90 s at most in all (`?settle=s`). `window.fire.sceneReady()`
(and `fire.figures().ready`, which captures wait on) is true only once the figures, the surface and
the programs are all in.

### The showcase in one page; the page let go when you leave

**The showcase** (showcase.html, ui/showcaseHost.js; 2026-12-01): its cards open their scenes inside
one page that stays loaded. The game (index.html) runs in a frame over the cards: while you read
them it loads `?warm=1`, a small scene of what most scenes share (two men walking, terrain with a
stream, a tree, grass tufts, flowers and stones, the sky: ui/showcaseWarm.js), its programs compiled
in the background, then held still (`fire.pausePage`). A card's link opens its scene in that page
(main.js `openPage`: the editor's scene load, as the Scene picker and the game menu do, then the
rest of the link: the walk, `at`, the weather, `advance`…; `sceneOfQuery` and `applyQuery` are
the start's own link handling): the programs compiled, the figures' sculpt, the textures and the
workers are there for the next scene. The address follows (`showcase.html?scenario=…` by
pushState); Back returns to the cards, the scene held still behind them; `showcase.html?scenario=…`
opened directly starts in it; **◀ Showcase** top right goes back. The films (the intro, the office
movie), the modes (`&mode=…`), the other pages (the Rig, the labs) and a link opened in a new tab
open as before, a page of their own; `index.html?scenario=…` is unchanged. test/showcaseHost.test.js.
Measured in a headless GPU Chrome (D3D11), from a card to its first steady frame (30 frames with no
hitch): crag, winterMorning, riverBank one after another 21.2, 11.6 and 16.2 s as pages of their own;
9.4, 5.0 and 4.3 s in the showcase (the warm-up in and held 14.5 s after it opens). A scene opened
after one with people no longer waits for its figures when they are loaded already (main.js
figuresStatus: it waited the full 20 s).

**Leaving the page** (ui/pageLife.js): Chrome keeps a page you go back from in its back/forward
cache, frozen and whole: its WebGL context and everything in the GPU, the workers, the world. On
`pagehide` the page now lets it all go: the frame loop stopped, the renderer disposed and its
context lost (the GPU's memory freed at once), the air solvers released, the world, its places and
the scene dropped; every Worker and AudioContext the page made (their constructors wrapped from the
first import on) terminated and closed. Back out of the cache (`pageshow` persisted) the page
loads again. test/pageLife.test.js. Checked in the browser (a pagehide dispatched): 6 workers ended,
the WebGL context lost, the frame loop and the world gone. The cache itself could not be had in a
headless Chrome driven over CDP (`BrowsingInstanceNotSwapped`; `npm run serve` also sends
`no-store`, which keeps a page out of it); without it, after going back the old page's memory is
the renderer's garbage until a GC (~900 MB → ~300 MB after one) and the GPU process keeps ~650 MB
against ~300 MB before the scene, with or without the teardown (~20–90 MB less with it).

### Help: the how-to for the showcase, the editor and the game (PLAN3 DN)

The showcase's cards only pitch what they are about (a title, one to three sentences, the links, and
**How to ▸**); the how-to is in **the help** (help.html, src/ui/help.js). One topic is shown at a time,
named by the address (`help.html#controls-move`; a section's id, `#sec-controls`, shows all of it),
in a tree on the left with a search over every topic (`/`), the pane the showcase has too: one
module for both, src/ui/navPane.js and navPane.css (`createNavPane({ block, item, store, single,
links })`; `single` for the help, `addText` for words an item is found by: the showcase adds each
card's help topic, so its search still finds a card by a key or a source file).

**How it is organised** (the `<h2>` sections, each a `<div class="topics">` of `<article
class="topic" id="…">` with an `<h3>`):

- **Start here**: the help itself, the showcase, the options of a scene's address.
- **Controls**: walking, acting and fighting, weapons and tools, gear, the camera, vehicles and
  mounts, the game keys, the gamepad, the game menu. Their tables are built from the bindings
  (src/ui/helpControls.js): `<table class="bind" data-controls="Move">` lists a group of
  ui/settings.js ACTIONS, `data-actions="view,bulletCam"` those actions, `data-pad="all"` every
  gamepad button, `<kbd data-action="interact">E</kbd>` the key bound now. They show the player's own
  keys (a rebound key with its default beside it) and follow a change made in another tab.
- **The editor**: at a glance, ▶ Play, ✎ Edit world, ⛰ Terrain, 🎬 Movie, scene files, the Rig,
  Groups, Objects, models, Story, its keys: the user's how-to, not this document's internals.
- Then **one topic per showcase card**, in the showcase's sections, its id the card's
  (`showcase.html#crag` ↔ `help.html#crag`): *What you'll see* (the card's detail, moved),
  *How to try it* (its keys and steps), *Open it* (its links, and back to its card), *Source files*.
  The editor's cards (scene files, the Rig, models, Story, Terrain, the game menu) are the editor's
  and the controls' topics.

**Opening it**: over the page, in a frame (src/ui/helpOverlay.js `createHelpOverlay`:
`help.html?embed=1#topic`), so the showcase's warmed scene and the editor's world stay as they were;
Esc, F1 or ✕ Close shut it. **F1** is the action `help` (ui/settings.js, Game group, rebindable in the
game menu): in the editor it opens the mode's topic (`HELP_FOR_MODE`, `helpTopicFor`: the Movie's
with its panel up, the controls while walking); in the showcase the card in view. The editor's top
bar has **? Help** at the end of its top row (TopBar `onHelp`); the showcase has Help in its header
and at the top of its pane, and each card's How to ▸ (Ctrl+click: a tab of its own). The help's
links go to the page under it (postMessage `help:link`): a scene opens in the showcase's page
(showcaseHost `open`) or the editor's (main.js `openPage`), a card's link scrolls the showcase to it,
anything else opens a tab. The showcase host leaves help links alone. help.html opened by itself is
an ordinary page (its links go where they say).

**Adding a topic**: an `<article class="topic" id="my-topic">` with its `<h3>` (and a `<p
class="lede">`) in the section it belongs to in help.html; it is in the tree and the search at once.
A new showcase card gets its topic of the same id and a `<a class="how" href="./help.html#<id>">How
to ▸</a>`; a new editor mode an entry in `HELP_FOR_MODE`; a new key binding is in the controls'
tables by itself (its group's table). test/help.test.js checks that every card has its topic, every
link to a topic or card exists, the tables match the bindings and F1 is the help's alone.

**The key change**: the scene information (the pane with the scene, its description and its
figures) moved from F1 to **F2** (action `info`). Settings saved before keep working: their F1 goes
to the help and the information to F2 (or to no key, if the player had put F2 on something else).

### Subtitles, the profiler

**Subtitles** (ui/subtitles.js): the radio, the shouts and your replies in a talk, at the bottom of
the screen with who says it, a few seconds each (longer lines longer), three at most; their size is
the Access tab's, which the dialogue box's lines follow too.

**The profiler** (**F3**; ui/profiler.js, sim/profile.js): the time each part of the simulation's
step takes a frame (the derived fields, heaters and water, snow and ice, the solids' two passes, the
air solver, the structure, debris and rigid bodies, the boats and ships, the cars, the guards' and
the squads' AI, the animals, the dragons and helicopters, the vehicle physics...), and the rest of
the frame (input, the walk, the places, the render, the HUD), as bars, most first, averaged over
about a second, with the steps a frame. Off, each mark costs one test of a flag.

### Projects and scene files: new, open, save, save as, bake (PLAN3 DH, EP)

A scene is a data file, `<name>.scene.json` (editor/sceneFile.js), in a **project**, a folder
(editor/project.js), opened, edited, saved and played as in an engine's editor. The built-in scenes
are **example projects** (`public/examples/scenes/<id>/`); no menu lists scenes. **🌍 Scene ▾ › File**:

- **New scene** — an empty piece of ground (it opens in Edit world).
- **Open…** (Ctrl+O; also 📂 Open… in the Play panel) — the **Open dialog** (editor/openDialog.js):
  - *Examples*: the example projects as cards (their thumbnail, title, category, description), a chip
    per category (the showcase's sections, with how many; *Other examples* for the scenes without a
    card), a search (every word, anywhere in the title, description, category); a card opens its
    project as it starts, or ▶ Play, 🚶 Walk in, 🎬 Movie (when it has one), ✎ Edit. A page cannot
    point the system's own dialog at the files it serves, so the examples are browsed here.
  - *On this computer*: **📁 Open a project folder…** — the browser's folder dialog
    (`showDirectoryPicker`, Chrome and Edge; asked for read and write: Save writes back into it), else a
    folder input (`webkitdirectory`: read only, Save goes to Save as); **📄 Open a scene file…** — a
    `.scene.json` alone (choose its `.bake` with it to start from that). A file dropped on the page opens too.
- **Save** (Ctrl+S) — into the project folder it was opened from or saved as (project.json, the scene
  file, library.json, models.json, its bake: written in place through the File System Access API), or
  into the scene file it came from; an example, or where the browser has no such API, goes to Save as.
- **Save as…** (Ctrl+Shift+S) — a new project: the folder dialog (choose or make an empty folder; its
  name the project's id), else the scene file downloaded (a project of one file: its library inside;
  ui/saveFile.js; on a shared page its `downloads` capability). An example saved as becomes a project of
  one's own (no `showcase`, no `uses`: the whole scene in its file, a variant's base applied).
- **Export scene file…** — the scene file alone (the save dialog, else a download).
- **Bake / Bake every place / Save bake as…** — below.
- **Starts as** — how the file starts when it is opened: *played as a place* (Play; tick *Walking in
  it* to start walking), *its movie played* (the intro's or the office raid's film, or the place's 🎬
  Movie of camera clips), *opened to edit* (Edit world). ▶ beside each plays it that way now.

A **•** before the scene's name in the bar means it changed since it was opened or saved. New, Open
and the examples ask first: **Save**, **Don't save** or **Cancel**. *Save in this browser* and the
version history are as before, under *In this browser*.

**The project** (editor/project.js, version 1): a folder:

```
my-range/
  project.json            { "format": "fireSim.project", "version": 1, "id": "my-range", "title": "…",
                            "description": "…", "category": "…",
                            "start": { "scene": "range.scene.json", "as": "environment", "walk": false },
                            "scenes": ["range.scene.json"], "thumbnail": "thumbnail.svg",
                            "library": "library.json", "models": "models.json", "bake": "range.bake",
                            "uses": ["portCity"], "showcase": "crag" }
  range.scene.json        its scene file(s) (below)
  library.json            { "format": "fireSim.library", "version": 1, "agents": […], "groups": […],
                            "stories": […], "clips": {…}, … }: its own agents, groups, stories, clips, sounds
  models.json             the imported models its scenes place (models/modelLibrary.js's library file, their
                          files inside as base64): taken into the browser's model library when it is opened
  range.bake              its start scene's bake (below)
  thumbnail.svg | .png    its picture in the Open dialog
```

- `start`: the scene it opens with and how (`as`, `walk`); `scenes`: its scene files (a project may hold
  several: one opened by `?project=<id>&scene=<a scene's id>`).
- `uses`: the example projects its scenes build on (a variant's `base`): referenced, not copied. A
  variant's base is looked up in the project's own folder first, then among the examples.
- A folder without a project.json opens as a project of the scene files in it (the one named like the
  folder, else the first, its start). A project's library is in library.json and in its scene file too
  (a scene file alone still opens with it; library.json's entries win).
- `showcase` (an example's): its card in showcase.html.

**The examples' folder** (`public/examples/`, its README.md says the same): `scenes/` (the example projects
and their `index.json`), `agents/`, `groups/`, `stories/` (each kind's examples and its `index.json`),
all written by `node scripts/scenes.mjs export`, and `rigs/` (rig event files, written by hand: rig/rigEvents.js);
nothing else (`check` says of anything else that it is not an example). The objects' examples are the project's
object library itself, `public/library/objects/` (📦 Objects, below: *The library in folders*; its `objects/` of
copies was dropped, PLAN3 HC). The
example projects were at `public/examples/<id>/` before (FEAT-177's third pass moved them): an index or a file not
found under `scenes/` is read from there, and an old address (`?scene=examples/<id>/<id>.scene.json`) from `scenes/`
(editor/project.js exampleUrls, movedExampleUrl; editor/fileMenu.js fetchFirst).

**The examples** (`public/examples/scenes/`): one project per built-in scene and per old scenario key that is
now a place of a world (91), each `project.json`, `<id>.scene.json` and `thumbnail.svg` (drawn from the
scene by `sceneThumbnail`: its start place from above, the ground, the objects as marks coloured by
kind; a few kB each), and `index.json` (`fireSim.examples`: the categories in the showcase's order, and
per project its title, category, summary, thumbnail, start, scene file, base and zone, places, movie,
showcase card, size): what the Open dialog shows without reading every folder. A variant's project
(`temple`, `crag`, …) holds only its variant file and uses its base's project (`fantasy`, `portCity`):
the large worlds are not copied. `public/scenes/` is gone: its files moved (with their history) to
`public/examples/scenes/<id>/<id>.scene.json`.

**The scene file** (version 1):

```json
{
  "format": "fireSim.scene", "version": 1,
  "id": "suvTrack",
  "name": "Test track: the luxury SUV (per-wheel dynamics)", "description": "…",
  "start": { "as": "environment", "walk": false },
  "scene": { "world": { "size": [130, 5, 60], "h": 0.25, "ground": "soil" }, "weather": { … },
             "timeScale": 1, "view": { … }, "objects": [ { "type": "terrain", "params": { … }, "x": 65, "z": 30 }, … ],
             "movie": { … } },
  "library": { "agents": [ … ], "groups": [ … ], "stories": [ … ], "clips": { … }, "partClips": { … }, "animSets": { … } },
  "bake": { "file": "suvtrack.bake", "version": 1, "keys": [ "1-…" ] }
}
```

- `scene` is a scene description as src/scenarios.js has always written one: the engine's models
  (src/models/index.js `MODELS`) with their parameters, a terrain's areas and brush layer (its
  `params.layer`), the weather, a world of places (`zones`, `startZone`, `places`), film cameras and
  the movie, groups placed with their definitions. Nothing in it is code.
- `start.as`: `environment` | `movie` | `edit` (`walk`, `zone` optional). Without it: a film (the
  intro, the office raid) starts as a movie, anything else as a place.
- A **variant** has `base` (another file's id) and `at` (`zone`, `weather`, `view`, `walkStart`)
  instead of `scene`: the old scenario keys that are now a place of a world (`temple`: the Fantasy
  world, starting at the temple).
- `library`: what of the editor's libraries the scene uses: the agents and groups it names, the
  stories with a node of it, the clips edited (with their sound cues and imported audio). Opened,
  they go into the editor's libraries (one of the same name replaced).
- An older Export JSON (a bare scene description) opens as a version-1 file.
- One file, not a folder or a zip: a scene has no assets of its own (models are the engine's;
  imported models are in the model library, and in its project's models.json; a clip's audio is a data
  URL in its clip). Its bake, being binary, large and made again from the file, goes beside it.

**Bake** (sim/bake.js): builds the start place's world now (or every place of a world: *Bake every
place*) — its voxels, materials, owners, fuel and temperatures, doors, heaters, people and vehicles
as they are put down, and the drivers' map of its ground — and keeps it: in this browser (the last
6 bakes), and with *Save bake as…* as a `.bake` file to keep beside the scene file. Opened again (or restarted while nothing changed, the air temperature included: a running sky
clock moves it), the place starts from the bake instead of building (the world ×6 quicker in node
over all the examples; the carrier's flight deck 2.2 s → 0.08 s in the browser). The rest of
opening a scene (shader programs, figures, textures) is not shortened by it. A bake is keyed by what the
build depends on: change an object, the voxel size (the quality setting changes it too), the air
temperature it starts at, or update the engine past a new `BAKE_VERSION`, and it is stale: the place
is built as ever (re-bake to have it quick again). Not baked: the renderer's meshes, the textures
(they have their own cache), the fires and the air at the start. Engine developers: bump
`BAKE_VERSION` in sim/bake.js when what the voxelizer or a model builds changes.

**Opening a project from a link:** `?project=suvTrack` (an example project: its start scene;
`&scene=<id>` another of its scenes), `?scene=suvTrack` (an old link: the example project that holds that
scene, a project's id or a place of a world's: `?scene=temple` opens the `temple` project, its base from
`fantasy`'s), `?scene=examples/scenes/x/my.scene.json` (an address), each with `&as=environment|movie|edit` and
`&walk=1`. `?scenario=<key>` opens the key's scene file (editor/sceneKeys.js: the index, the file, a variant's base;
read once each) with the link's own parameters (`&cam=`, `&beat=`, `&wind=`…), and the films (`?scenario=intro`, `officeMovie`, `spellHall`)
open that way as pages of their own. The showcase's cards link to the projects (`./?project=<id>`,
`&walk=1`, `&as=movie|edit`), opened in its frame by ui/showcaseHost.js as the editor opens them.

### Library files: an agent, a group, an object, a story as a file (PLAN3 FW)

The Rig's agents, 👥 Groups, 📦 Objects and the Story each have the Scene's **File** menu, at the top of their picker
(the top bar's ▾), one code path for the four (editor/libraryFileMenu.js; the format editor/libraryFiles.js):

- **New …** — the module's own + New (an agent, a group, an object, a storyline).
- **Open…** (Ctrl+O in the module) — the same Open dialog as the scene's, filtered to the kind: *Examples*
  (`public/examples/agents/`, `groups/`, `objects/`, `stories/`: their thumbnails, a chip per category, a search),
  *Yours* (the library in this browser, each with ⤓ Export), *On this computer* (a file imported). An example opened
  goes into the library (with what it needs) and is selected in its module.
- **Export “X”…** (Ctrl+S in the module) — the one selected as `<name>.agent.json` | `.group.json` | `.object.json` |
  `.story.json` (the save dialog, else a download); **Export all …** — the kind's whole library as one file.
- **Import…** — a file (or several) into the library; an older file is read too.
- A file of these kinds **dropped on the page**, in any mode (the Scene's too: a dropped `.agent.json` goes into the
  agents' library), or chosen in the Scene's *Open a scene file…*, is imported; a scene file opens as a scene.

The modules' own buttons go through it: the Groups' ⤓ Export file / ⤓ Export all / ⤒ Import…, the Story's ⤓ Export /
⤒ Import, the Objects' *Object file*, *Export all objects*, *Import…* (Import/Export section). The Rig's animation
library export (the clips and the agents as `fireSim.library`, in the animation editor) stays the clips' own file; its
file is read by Import… too (as agents, the clips with them).

**The file** (`fireSim.item`, version 1):

```
{ "format": "fireSim.item", "version": 1, "kind": "group", "name": "Rescue team", "description": "…",
  "groups": [ { …the group as ai/groups.js keeps it; its members name their agents… } ],
  "deps": { "agents": [ … ], "groups": [ … ],
            "objects": [ { …a model library entry, "files": [ { "name", "type", "size", "data": base64 } ] } ],
            "clips": { "clips": { "c_…": { … } }, "disciplines": { … } }, "animSets": { "soldier": { … } } } }
```

- The item (or every item: Export all) is under its kind's list (`agents`, `groups`, `objects`, `stories`), as its
  library keeps it. `deps`, what it needs that is not built in: a group's agents (its dog, its people), an agent's
  custom clips (any clip id of the clip library named in him: his skill-tree node clips) with their disciplines, his
  archetype's clip adjustments and the 📦 objects he carries, a story's groups (its conditions name them), its people
  (a talk's or a conversation's `with`) and its objects (by id or name). An object carries its files (its `.glb`, its
  photo, or the 3D files it was imported from) base64 inside. A sculpt is a built-in key; a face, a groom, garments
  (`looks.cloth`), marks and a body are the agent's own data.
- **Import**: an item whose name the library has, different, is a **clash**, asked in a dialog: *Keep both* (the file's
  renamed, "Lena 2"; the file's groups and stories that name it follow; the default for the file's own items),
  *Replace yours* (an object keeps its id: the scenes that place it find it), *Skip (keep yours)* (the default for what
  it carries). The same item is no clash (nothing changes). Clips merge by id (the file's over yours); an archetype's
  adjustments are added where yours have none. A group's or story's id taken by another gets a new one.
- **Older files read**: the Groups' Export JSON (`{ "kind": "fireSim.groups" }`: its members' `agentDef` taken out as
  deps), a bare story (the Story page's old ⤓), the model library's file (`fireSim.modelLibrary`), the Rig's library
  export (`{ "kind": "fireSim.library", agents, custom, animSets }`), a project's `library.json` (the kind asked for its
  item), a bare agent. A scene file is refused (*File › Open… in the Scene opens it*); the wrong kind says what it is.

**The examples per kind** (`public/examples/<agents|groups|objects|stories>/`): each a `<id>.<kind>.json`, its
`<id>.svg` (drawn from it: an agent standing in his clothes' colour, a group's formation from above, an object's shape
banded by its parts' colours, a story's graph) and the kind's `index.json` (`fireSim.itemExamples`: kind, categories,
items: id, title, category, thumbnail, file, summary, size). Made from the code (editor/libraryExamples.js) by
`node scripts/scenes.mjs export`, compared by `check`: the agents' presets (Foot soldier … Jeep) and the rescue team's
people (Lena, Tom, Ines, Ravi, Kaya the dog, Jonas: its scene file), the groups' presets and the rescue team's
two groups (Rescue team, Casualty), five designed objects (objects/examples.js: a pine crate, a steel drum, a traffic
cone, a rubber ball, a clay pot cut by a boolean) and, under *From the intro movie (rigged)*, the kraken, the frigate
and the pirate frigate (objects/shipObject.js: below, in 📦 Objects; the kraken is in the project library as its file, FEAT-200), the two stories of story/examples.js (their generated ids made
stable). Tests: test/libraryFiles.test.js, test/libraryFileMenu.test.js.

**The files are the source (PLAN3 HE, FEAT-205).** The page, the editor (the story's scene list), the film stages
(intro/introStage.js, office/officeStage.js, spellHall/spellStage.js: their files' JSON) and the scripts (bench, headless,
profile, trace: scripts/sceneFiles.mjs `sceneOf(key)`) open a scene from its file, not from src/scenarios.js:
`src/editor/sceneKeys.js` `sceneFiles(read)` (`index()`, `entry(key)`, `file(key)`, `open(key)` → `{ key, id, scene,
entry, base, zone, page }`; the page's `pageScenes()` fetches `examples/scenes/`, node's reads the folder). The scene
helpers live there too (`cloneScene`, `zoneScene`, `placeOrigin`, `surroundingsOf`, `placeBoxes`, `SCENARIO_ALIASES`,
`resolveKey`/`openKey` over a table), and the named weathers are a data file (src/data/weathers.json, `WEATHERS`).
src/scenarios.js re-exports them and keeps `SCENARIOS` only as what the files were written from, until the scenes-out
work deletes it.

**Adding an example:** write its project (`public/examples/scenes/<id>/`: project.json, the scene file, the
thumbnail; or save it from the editor) and list it in `scenes/index.json` (and give it a card in showcase.html: its
section is its category). For the scenes still in src/scenarios.js, `node scripts/scenes.mjs export` writes them as
before. `node scripts/scenes.mjs check` checks the files as files (the index and each project read, its objects of
types the engine knows, a variant's base and place there, the index's entries as the files say, no stray folder, the
library files read as their kind: exit 1 on any) and then says the drift from the code without failing;
`node scripts/scenes.mjs drift` fails on it (test/sceneFiles.test.js, test/projects.test.js, test/sceneKeys.test.js). A film's script (`scene.film`: the intro's, the office raid's)
is its file's own: export keeps it as the file has it, never writes it from code (PLAN3 DO). `node scripts/scenes.mjs bake [id …] [--all-places]` bakes
examples to `public/examples/scenes/<id>/<id>.bake` for a build or a demo machine (not kept in git); the editor
uses a served bake when it still fits. `node scripts/scenes.mjs list` lists them.

### Scene version history

**🌍 Scene ▾ › 🕘 Version history…** (editor/versions.js): the scene's versions, newest first, kept in
this browser (IndexedDB `fireSimVersions`, by the scene's name): kept by hand (*Keep this version*,
with a note), on *Save in this browser*, and by themselves every five minutes of editing while
something changed (the last 20 automatic ones). *Open* puts one back as the scene (undo goes back
to before it). Undo itself (↶ / ↷, Ctrl+Z) keeps the last 60 whole-scene states of Edit world and
the Terrain mode.

### Files to keep on a shared page

The film recorder's video (cinema/director.js) and the JSON exports (the scene, a story, an
animation, the library) are handed over by ui/saveFile.js: on a page published on claude.ai (the
editor built as one file, `scripts/build-rig-artifact.mjs`) through the page's `downloads`
capability, which asks the viewer (publish it with `capabilities: { downloads: true }`); anywhere
else by a download link as before.

### The panels' DOM helpers (src/ui/dom.js; PLAN3 EH)

The editor's and the Rig's panels built their elements with their own copies of the same helpers
(the [audit](engine-audit.md#23-editor-panel-helpers-p3-s)'s #23): `el()` in 8 editor files (cinema
panel, editor, file menu, film pane, model library, patrol panel, terrain mode and panel), a
props-style `el()` in 4 of the Rig's (face, groom, sculpt, weather), `mk()` in 12 (the animation and
clip editors, the soundtrack, the groups' and objects' panels, the props, the agent, attach, parts
and overlay panels, the clip transport, the stage), `slider()` in 9. Now one module:

| call | what |
|---|---|
| `el(tag, attrs, ...kids)` | attributes: `class`, `style` (css text), `html`, `on…` listeners, `true` an empty attribute, `false`/`null` left out; kids flattened, `null`/`false` left out (a `false` child was written as the text "false" by some copies), text as text |
| `h(tag, props, ...kids)` | the element's own properties assigned (`className`, `textContent`, `type`, `value`…) |
| `mk(tag, cls, ...kids)` | a class and its text (one string or number) or its children |
| `slider(label, { value, min, max, step, show, id, rowId, title, cls, out, live, commit }, on, { onStart })` | a labelled range and its read-out; `on(v, false)` while it moves (`live`), `on(v, true)` when let go (`commit`); `.set(v)`, `.input` |

The panels' own `slider` signatures stay as one-line adapters onto it (their call sites unchanged);
the animation and clip editors' (`ae-sl`, a `<b>` read-out, the editing held off the ticks), the groups'
and objects' (`sl`, the raw value), the groom's, sculpt's and face's (live and committed), the weather's
(its row's `data-id`). Left: rig/clothPanel.js (the cloth's own work, another branch), story/conversationEditor.js
(its `el` sets a property where the element has one: a third rule), and the Rig's and the editor's outliners
are not yet through ui/navPane.js `createNavPane` (the help's tree with its search; the film pane uses its
word search). test/smallMerges.test.js checks the four on the test DOM.

### Browser storage (src/ui/store.js; PLAN3 EH)

Five places opened IndexedDB each their own way (the [audit](engine-audit.md#24-browser-storage-p4-s)'s
#24): the saved games' and the scene versions' (ui/saveStore.js `openKvStore`), the model library's
(editor/modelStore.js `idbBackend`), the bakes kept (editor/fileMenu.js), the PBR texture cache
(render/pbr.js); some failed in a private window, none told a full quota from another error. Now one:

| call | what |
|---|---|
| `openDb(name, stores, { idb, version, onFull })` | a promise of a database, never rejected, opened once a page per name: at the version it has, its stores made; a store a newer page asks for and the database has not yet added by opening the next version (nothing lost); a private window, a refusal, a blocked upgrade or no IndexedDB (node): a `MemoryDb` for the page's life, the same calls (`db.memory`) |
| `db.get`, `getMany`, `all`, `keys`, `put`, `putMany`, `del` | by store and key; `put`/`putMany` resolve false when the browser's quota is full (`db.full`, `onFull` told once, else a warning) instead of failing the caller |
| `db.tx(stores, mode)`, `db.raw` | the raw transaction (the saved games' own two-store writes) |
| `prefs.get`, `set`, `json`, `setJson`, `del` | localStorage that never throws (no storage: for the page only) |

The saved games' store rejects a save that does not fit with `err.quota` ("browser storage full: not
saved"); the model library's put the same. test/smallMerges.test.js: a small IndexedDB in memory (its
versions, stores and transactions): the calls, a store added by the next version with the old data
kept, the quota, a private window and none, `prefs` with a refusing localStorage.

### The editor's one stage (src/render/stage.js; PLAN3 EJ)

Every editor view that shows one thing on its own draws through one stage: the Rig (the figure, the squad,
the vehicles, the vehicle parts, the dragon, the phoenix, the helicopter, the sculpt panel, the animation
ghosts), the 📦 Objects module (sculpt and paint), the 👥 Groups preview, the camp, the model library's
pictures and its object editor's preview, and the two labs (faces.html, creatures.html). Before, each made its
own WebGLRenderer (five in the editor's page, one each in the labs) with its own lights and exposure (0.85 to
1.0), its own environment or none, and no grade: a figure in the Rig was darker and bluer than in the game,
a model's picture flat and bright ([audit §11](engine-audit.md#11-editor-stages-p2-l)).

```js
import { editorStage, STUDIO } from '../render/stage.js';
const S = editorStage();                 // the one stage: one WebGLRenderer, made the first time a view asks
const v = S.view({ canvas, pixelRatio: () => Math.min(devicePixelRatio, 1.5),
                   shadow: { half: 17, near: 1, far: 50, at: [0, 0, 0], normalBias: 0.035 } });
const renderer = v.renderer;             // the shared renderer as this view sees it (below)
v.setSize(w, h);                         // CSS px: its canvas's drawing buffer that times its pixel ratio
renderer.render(scene, camera);          // drawn by the stage, copied into this view's canvas
await S.thumb(object, { size: 128 });    // a picture (a data URL), queued: one a frame
S.stats();                               // { views, drawn, thumbs, queued, canvas, rig, memory, programs }
```

- **The studio** (`STUDIO`): the world's light by day. The key is the world's sun (0xfff2dd, 2.2), its shadow
  framed per view (`shadow`: its half size, near, far, the point it looks at, a number, an array or a function;
  its biases); the fill the world's hemisphere light at its share with the image-based light (1.1 × 0.4) and an
  environment map made once from the world's sky dome (render/sky.js, the sun 40° up, clear, over a dark ground,
  as render/view.js `initEnvironment`) at the world's 0.9; a cool rim from behind (0.7). The world's ACES tone
  mapping at exposure 1.0, PCF shadows. Made once and moved into the scene being drawn (`studio`): the light
  count never changes, so no shader compiles going from one module to another. The Rig's vehicles, dragon,
  phoenix and helicopter hide the stage's other things while they play: never the studio.
- **The light rig** (render/lightRig.js): one `LightRig` (6 point and 4 spot slots, one spot with a shadow)
  in the studio, `retarget(scene, camera)` before each draw: the stand-ins under that scene lit (the Rig's
  flash-bang and grenade, the soldiers' flashlights, the tank's and rocket truck's muzzle flash, the jet's
  afterburner, a wreck's fire). Made with `hook: false` (updated by the stage, not by the scene's
  `onBeforeRender`) and registered for `requestLight` only where there is no other rig (a lab, rig.html): in the
  editor's page the world's rig keeps the one-offs.
- **The grade**: render/post.js `GRADE`'s contrast (1.06) and saturation (1.08) as the 2D canvas filter the
  picture is copied out with (`grade: false` for none); the world's other post passes (AO, bloom) are not drawn.
- **The views** keep their own canvas (a 2D one: the pointer events, OrbitControls and TransformControls, the
  captures' `toDataURL`, its size on the screen). The stage draws into its own canvas, grown to the largest view
  and never shrunk, in the view's part (viewport and scissor), and copies that part out. `v.renderer` is the
  shared renderer seen through the view: `domElement` its canvas; `setSize`, `setPixelRatio`,
  `getPixelRatio`, `getSize`, `getDrawingBufferSize`, `setAnimationLoop` (requestAnimationFrame) and
  `dispose` its own; `render(scene, camera)` to the screen goes through the stage, into a render target as
  three does (the camp's monitors, lit by the studio too); `info`, `compile`, `getContext` the shared ones.
  The modules' code is otherwise as it was.
- **The textured looks** (PLAN3 HL): the stage's renderer is registered with render/pbr.js `pbrDrawsWith`, so every
  library material it draws (render/pbr.js `material()`, whoever made it: objectModel, a vehicle's mesh, an
  imported model's looks, render/materials.js `mat()`) uses the stage's copies of the baked layers
  (`pbrStageContext`). Each layer is read back from the world's renderer when a material first asks for it. A
  picture waits for that read and is drawn again. The 📦 Objects panel's **Look** / **Variant** select (the
  frigate's flags, a breed, an ape's build: objects/objectLooks.js) redraws the object in that look, and Place
  writes `<id>#<look>`; the assistant's `placeObject { object, look }` does the same.
- **The pictures**: editor/modelLibraryUi.js `renderThumb(object)` is `S.thumb` (a promise): one a frame
  (a timer when the page is hidden), 128 px from a three-quarter view on the panels' grey, its shadow framed
  round the object.
- **Lifetime**: the stage is made by the first view; a view's `dispose` (the module's) stops its loop; the
  editor's `life` (an `Owned`) frees the stage with the editor (`disposeEditorStage`): its views, its queue,
  its renderer and context.

test/editorStages.test.js: the two renderers in src/ (the world's and the stage's) and none in the labs; the
stages without lights, exposure, tone mapping or environment of their own; no three.js point or spot light in
src/ but the rig's; the studio's values read from render/view.js and render/post.js; one rig retargeted from
scene to scene lights only the stand-ins under the scene it draws; the stage freed with the editor.

## Agents and squads (the Rig)

The Rig makes **named agents** (ai/agents.js): a foot soldier, a knight, a sniper, a medic… all of
the human kind, each with his own skill tree, gear, hair, clothes, skin and build.

**The picker.** The top bar's `🦴 Rig: <name> ▾` (editor/editor.js `rigMenu`) has the File section
(**New agent…**: rig/agentPanel.js `openNewAgent`, its name, then its kind and what it starts from; **Open…**:
the agent library by kind, searched, and after it the other rig objects (a squad, the dragon, the phoenix, a
car, a jet, a boat, the helicopter…), every dog breed, species and stand-in vehicle and the rigged objects
(libraryFileMenu.js `rigOthers`, `openRig`); Export, Import). **⧉ Duplicate**, **✎ Rename…** and **🗑 Delete…**
of the agent shown head the Rig's second row. The library is seeded once with the presets
(`ensureLibrary`, `AGENT_PRESETS`); one deleted is not put back.

Picking an agent loads its whole definition onto the Rig's figure (rig/stage.js `applyAgent`): what
he is deployed as, his role and experience, his kit, his tree, his looks (a period garment too), his
body and sculpt, his clips adjusted his way and the clips added to his tree. The agent picked is
kept for the next visit (`fireSim.rigAgent`), shown in the bar, and is what Edit world's **From the
Rig** places: one guard (models/enemy.js `agent`: his name, tree, gear, looks, body, clips) where
you click.

**A companion at heel** (Agent › **Companion (at heel)**: a dog breed, a species or a dog or animal agent of
the library, on his left or right; ai/agents.js `normalizeCompanion`). The Rig walks it beside him
(rig/standIn.js `heelStep`). In the world it comes with him wherever he is placed: Edit world's **From the
Rig** (models/enemy.js `agent`), a squad of agents (models/squad.js) and a 👥 group's man (models/agentGroup.js)
carry it as `companion` (ai/agents.js `companionSpec`: a breed's or a species' as it is; a library agent's
from the library, else from its copy kept in him, `companion.agentDef`, which groups and the From the Rig
button copy in so the scene stands without the library: `withCompanionDef`, ai/groups.js `withAgentDefs`),
and models/voxelizer.js `placeObject` spawns it with him (sim/companions.js `companionCreature`): a **dog**
is a working dog (sim/dogs.js) with him as its `handler` at heel on his side (`heelSide`; in his squad,
`unit`, it takes the squad's orders as its dogs do: track, search, hunt, back to heel), sitting when he
stops; an **animal** (sim/animals.js `followStep`, `a.handler`) follows him at its spot (further out for a big
beast: `heelOffset`, a horse led a body's width off) at a pace for how far it is (a bird flies to catch up),
faces his way there, a cat sitting when he has stood a moment; neither sleeps on the way nor joins a herd
or flock of its kind. One heel spot for all of them (sim/companions.js `heelSpot`; the Rig's too).

**Saving: autosave.** Every change, in the Rig's sections or on the figure (his tree, gear, body,
the clips added to his tree, a clip adjusted), is written to the agent in the library a moment
later; the Agent section says **● Saving…**, then **✓ Saved: "Knight"** (or ⚠ when the browser
will not keep it). Only the man the agent was loaded on is saved to it (in a squad, another man
selected is not). A figure that is no agent of the library says so and offers **💾 Keep as a new
agent**.

**The sections** (the workbench's own sections of an agent, after its shared ones (FEAT-170), per kind of agent:
rig/agentPanel.js `sectionsFor`; his Clips are the workbench's Animations, his Hit zones its Hit zones):

- a human: **Agent** · **Looks** · **Body** · **Skills** · **Gear & loadout** · **Clips** · **Hit zones**;
- a dog, an animal or a vehicle: Agent · Looks · Skills · Clips, on a **stand-in** of its own (rig/standIn.js): the
  men hidden and the camera on it; its figure as the world builds it (render/dogs.js, render/animals.js, a fitted
  library body such as the camel; rig/vehicleMeshes.js, suvMesh.js, tankMesh.js, motorcycleMesh.js). **Clips**: the same
  🎬 Animations panel as a human's (rig/overlays.js `openAnimsOverlay`), with its kind's cards (editor/animations.js
  `animationGroups`; a hoofed beast's and a rigged object's: stand, gaits, graze, alert, lie, jump, rear), played on it on the spot (gaits on a treadmill at their speed,
  a vehicle's wheels and body); ▶ / ⏸. **Skills**: a dog's sliders; an animal's instincts (its species': sight,
  hearing, nose, alert and flee distances, speed, bite); a vehicle's crew seats (ai/crewSkills.js `vehiclePosts`).
  Edit world's dogs, animals, SUVs, tanks and motorbikes open the Rig on theirs (rig/objects.js `STAND_IN_TYPES`:
  the library's agent like it, else it as it is).

The Rig's rigged objects of 📦 Objects (a camel made from a photo) are in its Object drop-down
(rig/objects.js `rigTargetForEntry`), on a stand-in with their own skinned body. Every object on the Rig's stage
turns, pans and zooms with the same buttons (the dragon's, phoenix's, helicopter's and vehicles' clicks no longer
swallow the pointerup the orbit ends its drag on).

An object rigged **as an octopus** or **on pivots** (📦 Objects: the kraken, the frigates) is listed there too
(*rigged as an octopus* / *rigged on pivots: a ship…*, rig/objects.js `rigListLabel`) and opens on a stand-in
of kind `'rigged'` (rig/standIn.js; render/riggedObject.js `buildRiggedFigure`: its bones from the rig, its own
mesh skinned to them, shown about 3.6 m across so a ship fits the Rig's view). Its sections are Animations and
Skills (rig/agentPanel.js `sectionsFor`): **Animations** its `RIG_CLIPS` (editor/animations.js: *The octopus* or
*Its moving parts*), played by code (`poseRigged`: the arms stirring, swimming up off the ground, the front arms
reaching and curling in, the leading arm rearing and lashing down; the rudder and wheel, yards braced, guns
elevated, the capstan round); **Skills** what it is rigged as, its bones, IK chains and pivots.

**🦴 Keys: any creature's moves by keys and IK** (rig/beastClips.js, rig/beastClipPanel.js). A dog or an
animal on a stand-in (a camel, a horse, a cat, a shepherd) has **🦴 Bones** (its skeleton drawn over it) and
**🦴 Keys…** beside its ▶ Play. Its bones are whatever its figure has (`bonesOf`: a skinned beast's skeleton,
or a jointed figure's body, neck, head, jaw, legs and tail), its IK handles found from them (`ikHandles`:
each foot on its leg, the head on its neck, the tail's tip, the body moved; a rigged object's own chains,
`F.chains`: each octopus arm to its tip and its mantle; a skeleton named `<chain><i>_<k>`, each such chain). Start from any of its moves,
baked into keys (`bakeClip`: a gait over one stride, an act over its own time, a key every 0.1 s), or from
it standing; drag an orange ball (its chain follows: CCD, `ikChain`), the green one (its body), or click a
bone line to turn it: every change keys the frame shown. The timeline: the frame (a slider), its keys, ◀ ▶,
▶ play, + Key / ✕ Key, its length, looped or once. **💾 Save** under one of its moves' ids plays the keys in
place of the built-in move, in the Rig and in the world (render/animals.js `poseAnimal`, render/dogs.js
`poseDog` read `clipOf`); a new id is a move of its own (▶ under its animations). **↺ Built-in again**
removes it. Kept in this browser (`fireSim.beastClips`) by its body's entry, its species or its breed.
**Plays (when saved)** (FEAT-208, PLAN3 HM; rig/beastClips.js `playClip`): how the clip goes over the built-in
move. *Replaces its move* (the default), *Layered over it* (each bone turned toward the keys by the **Weight**)
or *Added on top* (the keys' change from the first key, × the weight: a nod, a breath over any gait). *By the
stride's phase* (a looped gait's default) samples it at the built-in move's stride phase (`F.phase` × its length,
advanced by the distance covered), so a gait baked at one speed keeps its footing at any speed; *by the time* (an
act's default) at the world's time. A moving creature (its act `move`) plays the clip saved under its gait's id
(`F.gait`: walk, trot …; `clipOf`). On the stage the clip being edited shows its keys as they are; a saved one
plays over the built-in move as in the world.
The dragon (its pane's **🦴 Keys…**: its acts and `wingbeat`) and the snakes are keyed the same way over what
drives them: their spines are set from the trail (render/dragon.js, render/animals.js), so a clip there is *layered*
or *added* (the trail keeps the shoulders' bone, the neck and the tail turn under the keys); the dragon's wingbeat
plays on its wing bones by its `flapPhase`. On the stage the dragon is drawn as its skeleton, its neck, tail and wings
IK chains (rig/dragon.js `dragonChains`).

**A creature's Hit zones and Clips** (a dog's or an animal's agent in the Rig): its Hit zones section draws the zones of models/creatureZones.js on its bones (rig/creatureHitZones.js: the head ×3, the heart and lungs ×2.2, the neck, belly, haunch, legs and tail), following its pose; a click on one, or in the list, tells what a round there does. The simulation uses the same table (sim/wounds.js: a round that meets an animal takes its zone's ×; a leg makes it limp, slower). Its Clips section has its own transport along the bottom, as a human's: the clip, ⏮ ▶/⏸, its time scrubbed (held there), ×0.25..×2 and 🦴 Keys….

**Dialogs and messages** (ui/dialogs.js): the editor asks in its own small dialogs (`askText`, `askConfirm`: Enter / Esc, a red button for a delete), never the browser's prompt / confirm / alert, and every module's messages show in one place, bottom middle (`notify`; a problem in red, `fail`). In Edit world, as in 📦 Objects, G moves the gizmo and R turns it (W and T still do); Shift+R opens the Rig.

**⤓ .glb** (a rigged object of 📦 Objects on its stand-in: **⤓ Export rigged .glb (with its moves)** beside 🦴 Keys,
as the Objects module exports it, above; a human: **⤓ .glb** under the list of men, for the man selected;
operator/figureGlb.js `writeFigureGlb`). The man's file: his skinned body, carrier and sling on his skeleton
(operator/rig.js `BONES`: 22 bones, root … footL, with the weapon, mag, bag and drone bones), his helmet, pack and
weapons on their bones, and his clips as glTF animations (those his agent may play: editor/animations.js
`animationGroups`, allowed), each **sampled as a figure plays it** (`fig.play`, held a frame at a time by
`setPhase`, `update`: his weapon's style and the clips' adjustments in it, not only the raw keys) at 30 fps over its
length, every bone's turn and the place of those that move; sampled on a figure of his own (the same assets and
loadout: a draw or a holster moves his kit, so the one on the stage is left as it is), the tracks put on his
bones; written by three.js's GLTFExporter (skin, inverse binds, animations; a few clips at a time, the page
drawn between: all of his some 300 clips are about 12 MB of keys). Not in his file: his body's fit to his own
proportions (sim/body.js: the clips are the average man's) and what the world lays over them (aim, IK to a ledge).

**✋ Pull the cloth** (Animations › beside Damage on click; operator/clothFigure.js `setPull`, `grab`, `drag`,
`letGo`; sim/clothDrape.js `LiveCloth { all }`, `hold`, `release`, `nearest`). His clothes by pattern are
simulated close up, every garment (all but its pinned edges and the shoes), whatever the quality; drag a
garment with the mouse and it follows the hand, no further than its tether to his skin, the cloth round it
pulled along; let go and it falls back (a fitted garment eases back onto him, a cape swings). His clothes go on
moving while the transport holds his pose. With no garments cut by pattern, it says where to add them (Agent ›
Looks › 👕 Garments by pattern…).

The Rig opens held: the figure stands at its clip's first frame until ▶ or a clip is picked (nothing plays by itself).
The clip transport and the Force box under the view are panes (ui/panes.js: ⠿ to move them to an edge or to float, ✕
to fold); the docked overlays (🎬 Animations, the skill tree, the clip editors) move by their header and resize by
their corner, kept per kind (ui/overlay.js, localStorage `fireSim.overlayBox`; double-click the header: back).

1. **Agent**: name (renamed in the library), kind (`KINDS`), notes; the autosave's state; 🪖 Squad designer…; a human's
   **Voice**; and a human's **Kit** (rig/agentKitPanel.js `mountKitSection`, PLAN3 EV; the help topic `editor-agentKit`):
   what he carries and wears, each choice optional (none allowed), put on the figure at once (the stage's `setKit` →
   `wearKit` → OperatorFigure.setLoadout → operator/kitGear.js `wearKitGear`: the live preview on the editor's one stage)
   and autosaved with the agent. Its groups fold (their open state kept while the Rig lives):
   - *⚔ Hand weapons*: the weapon by group (knives, swords, axes, polearms, maces and hammers, bows, firearms: ai/agentKit.js
     `HAND_WEAPONS`, each a primary of ai/loadout.js), the hand, a second weapon for the other hand (`dualOk`: two of a
     one-handed kind, katana and wakizashi, sword and dagger), where a blade is sheathed (the left hip, across the back, the
     right thigh) and whether it is drawn (sheathed: in its scabbard until he fights), a spear's banner colour; a line on what
     his tree lets him do with it (throwBlade, dualWield; a two-handed weapon with a dead arm);
   - *🛡 Shield*: its kind (`SHIELD_KINDS`), its stuff (`SHIELD_MATS`), its design (`DESIGNS`) in two colours, **🖼 A
     picture…** (a file scaled down to 256 px, a PNG or a JPEG under `MAX_IMAGE`: kept in the gear as a data URL), its kg and
     block chance;
   - *🥋 Armour and clothing*: the layers as worn (`ARMOUR_LAYERS`) and their metal, a cloak, a mantle, a surcoat or a
     tabard over them and its colour, the loadout's vest; **👕 Garments by pattern…** opens the Looks tab (the clothes by
     patterns: shirts, trousers, coats, robes, dresses, uniforms);
   - *⛑ Head and face*, *🥾 Footwear*, *🔨 Equipment* (each tool on the belt or in the hand), *🪄 Wand or staff* (in the hand,
     on the belt or the back);
   - *💍 Jewellery and accessories*: his looks' `jewellery` (necklace, chain, earrings, studs, rings, a bracelet, nose, brow
     and lip piercings) and `metal`; the gear's accessories (a belt, pouches, a chalk bag, a harness);
   - *🩹 Skin*: freckles, bruises by zone, a blind eye (his looks: `freckles`, `bruises`, `blindEye`, shown on the Rig's
     figure through operator/faceAnim.js `lifeOf` as in the world); **+ Scar** at a spot and size (ai/agentKit.js `scarAt`:
     a segment into his body's skin layer, `body.layers.skin.scars`, the sculpt mode's own), ✕ to clear them, 🗿 Sculpt…;
     tattoos (his looks' `marks`, up to four: a spot, a design or a picture, its size, its turn, its ink);
   - *🦿 Limbs*: each arm and leg sound, weak or paralysed, a crutch, and what it leaves him (`limbEffects`);
   - the weight of it all and what it does (ai/loadout.js `loadSummary`), and its cost on him (the stage's `kitStats`: its
     pieces, triangles, the ms it took to make).
2. **Looks** (`LOOKS`, in `LOOK_GROUPS`), shown on him as they are set and drawn so in the world
   (render/enemies.js `setLooks`, `outfitFor`):
   - *Clothing*: its colour over the camouflage and how much of it; a **period garment** drawn on
     the body (operator/garment.js: a seaman's, a villager's, a gentleman's coat, a pirate's) in
     place of what he is deployed as wears, and its colour;
   - *Hair*: none, short, long, a ponytail; its colour; the **beard** (clean shaven, stubble, full);
   - *Skin and face*: skin tone, **age** (grey, lined), tattoos;
   - *Extras*: chains across the chest, a rope coiled over the shoulder.
   A dog's looks: breed (build, coat), size, markings; an animal's: species, coat, size, markings; a
   vehicle's: type and paint.
3. **Body** (rig/bodyPanel.js `mountBodySection`; sim/body.js): his skeleton's proportions. A preset
   to start from (average, tall and lean, short and stocky, heavy, woman, teenager), then each bone's
   length and width on its own slider (shown in cm where it is a length), live on the figure; his
   height (the bones' lengths added up), mass, reach and stride read out. **🦴 X-ray** and **🫀 Echo**
   draw his own anatomy on the stage's figures, on their bones (operator/rig.js `showAnatomy`).
   **↺ Average** puts his bones back (his muscle, fat and sculpt kept);
   - **The design** (PLAN3 FH; rig/bodyDesignPanel.js `mountDesignSection`, sim/bodyDesign.js; above the bones, and
     the same block at the top of the sculpt mode's Body tab): **Start from** a whole design (a thin runner, an
     athlete, a strongman, a bodybuilder, a heavy man, a tall and a short woman, an old man, a teenager); **🎲 Random**
     (a body within plausible ranges; 🎲 Man, 🎲 Woman), **↺ Reset** (the average man, his brush sculpt kept);
     **Build** (every muscle together), **Body fat**, **Age**; the folds **Muscle by group** (neck, shoulders, chest,
     back, arms, forearms, abs, glutes, thighs, calves: volume and definition), **Fat by region** (belly, hips,
     buttocks, thighs, chest, arms, face and neck) and **Posture · left against right** (stoop, spine curve, head
     forward, lean; arm length, arm width, leg width). **Layers shown**: 🦴 Skeleton, 💪 + Muscle, 🧍 + Fat and skin,
     👕 + Clothes (a view opens the sculpt mode on it: his bare body is made there). **👕 Clothes cut for this body…**
     opens the Cloth tab's pattern editor; his clothes are draped again on the body as it changes
     (operator/rig.js `setBody` → `cloth.set`). The read-out under the buttons: height, mass (lean and fat), BMI,
     strength, the stamina's drain, balance and the centre of mass's height, floats or sinks, how much of him swings,
     the voice his body gives. Each change sets his body on the figure at once (the preview) and is saved with the
     agent.
   - In the sculpt mode (`rigSculpt.setLayerView(view)`): the skeleton view draws his anatomy's x-ray with his
     body's meshes hidden; the muscle view draws his own muscle under the least fat as muscle (a view: his layers
     stay his); **Skeleton** folds out the bones' sliders there too; **✥ Drag bones** (rig/boneHandles.js) puts
     sixteen handles on his joints: an elbow, a wrist, a knee or an ankle dragged along its bone lengthens it, the
     neck's and the spine's joints the same for the trunk, the crown sizes the head, a shoulder or a hip dragged out
     widens him (both sides together; `rigSculpt.handles.drag(id, [dx, dy, dz])` for a script). **See him move**
     (⏸ Still, 🚶 Walk, 🏃 Run, ⤒ Jump; `rigSculpt.setMove(clip)`): his clip played so the swing of his fat and muscle
     shows as it is designed; while the mode is open he is held in a close-up (`fig.faceCloseUp`: the ladder's close
     rung whatever the stage's camera has him at; on the Agent tab's stage he is on the rung his distance gives him).
   - **🗿 Sculpt…** (rig/sculptPanel.js `openSculpt`; the sculpting tool's phase 2): the sculpt mode.
     The selected man framed large on the stage, his kit off and his clothes drawn as his skin, his
     clip held where it is (⏸ Hold pose: sculpt in any pose; 🎒 Kit and 👕 Clothes bring them back),
     the panel in the left dock:
     - **Brushes** (sim/bodySculpt.js): Pull, Push, Smooth, Inflate, Pinch, Flatten, Crease, Grab;
       🖌 Mask and 🧽 Unmask paint the mask. Radius (`[` `]`), strength, falloff (smooth, linear,
       sharp, constant), Symmetry (X: the trunk, head and legs across his middle; an arm onto the other
       arm by its own frame, as the arms hold the rifle differently). A ring on his skin under the
       mouse; a stroke where he is hit, beside him the camera turns as ever.
     - **Mask**: shown in blue on him, ⇄ Invert, ✕ Clear. **Layers**: each named, its strength 0..2
       (dial it out, back in, or exaggerate it), the radio the brushed one, ＋ Layer, ✕. **↶ Undo /
       ↷ Redo** (Ctrl+Z, Ctrl+Y) by stroke and by layer step.
     - **Muscle** per group (volume −1..+1 and definition), **Fat** (his body fat 4–45 % and where it
       sits: belly, hips, buttocks, thighs, chest, arms, face and neck), **Skin** (veins and tendons, by default by his leanness
       and muscle; age; ✚ Scar: click its two ends on him), with build presets (lean, athletic,
       bodybuilder, skinny, heavy, obese, old).
     - **See into him**: 🦴 X-ray, 🫀 Echo (his vessels and organs with his muscle and fat as shells:
       how deep they are on him), Skin.
     - **Weather on his skin**: phase 5's masks previewed (wet, mud, snow, sweat).
     - The read-out: height, mass, fat, strength, veins, the sculpt's bytes as saved. Each stroke or
       slider sets his body (`layers`, `sculpt`) on him; the autosave keeps it with the agent.
4. **Skills**: who he is deployed as, his tree in a few lines, **🌳 Open skill tree**; a dog's
   tracking, hunting, guarding and search; an animal's hunting.
5. **Gear & loadout**, **Clips**, **Hit zones**: as below.
   **Gear & loadout › Attachments** (rig/attachPanel.js, PLAN3 CV): what is fitted to his primary:
   the optic (red dot, scope), the muzzle (suppressor), under the barrel (foregrip, the 40 mm launcher
   and its rounds), bipod, light, laser; what does not fit that gun is greyed out, and the scope on a
   marksman rifle and the bipod want the marksman's branch of his tree (when he has one). Kept in his
   kit (saved with the agent), weighed in the loadout, drawn on his weapon (operator/attachMeshes.js);
   a line says what it does (the report's dB, the rise, the zoom levels, the weight and length).

**The skill tree** (rig/overlays.js `openSkillsOverlay`) opens as an overlay **over the stage, not a
screen of its own**: in the stage under the top bar (ui/overlay.js `openOverlay({ host })`), as the
left dock (the outliner makes room for it), the properties still on the right, the figure framed
live between them (rig/stage.js `viewFrame`: the camera's view offset); ✕ or Esc closes it. A
discipline clicked opens; a skill clicked is **selected**: its card over the tree
(`mountNodeCard`):

- **Learn** / **✓ Learnt: forget** (a double click on the skill does it too);
- **▶ Show its animations**: its clips played on him one after another, beside the overlay; ▶ on
  each one alone;
- **+ Add animation**: any clip (the built-ins by group, the custom clips) put on this skill, for
  him (saved with the agent: `nodeClips`) or, ticked, **for all agents of his kind**
  (`fireSim.nodeClips`); he then knows it through that skill (ai/skills.js `knows`, the animations'
  cards: "added to Firearms"), in the Rig and in the world (`agentToMan`);
- **＋ New animation…**: the clip editor's New animation, stacked over the tree (← Back to it), the
  new clip put on this skill;
- **✕** takes an added clip off again.

**The animations** (`openAnimsOverlay`) open the same way, in the Clips section: cards in groups
(`animationGroups`: moving, weapons, close combat, blades and bows, ropes, water, vehicles…); a
click plays one on the figure. A clip his kind, skills or gear rule out is greyed, the reason on its
card ("needs a sword"); a dog, an animal and a vehicle have clips of their own
(editor/animations.js `DOG_CLIPS`, `ANIMAL_CLIPS`, `VEHICLE_CLIPS`).

**The Hit zones section** shows the zones on the figure while it is open: coloured volumes on his
bones drawn over his body (operator/rig.js `showZones`: no depth test, since they sit mostly inside
it and the skin hid them: that is why they "did not show"), the one picked brighter; a click on him
picks one; their list is in the left dock in that section only (no longer always in the outliner).
A dragon's, phoenix's, helicopter's or vehicle's hit parts are shown the same way while its section
is open (the workbench's Hit zones and View, below, are the same for every kind).

### The Rig workbench: one way for every kind (FEAT-170, 172, 173, 174, 179)

Every rig item (the soldier, a dog or an animal on its stand-in, the dragon, the phoenix, the
helicopter, a car, a jet, a boat, the rowing boat, a parts rig such as the tank, a rigged 📦 object
such as the palm) is worked in the same pane, 🧩 Rig workbench (rig/rigWorkbenchPanel.js), with the
same sections in the same order: Animations · Events · Hit zones · View · Hit it · Skeleton & IK ·
Physics & environment · Tuning · Layout (rig/rigWorkbench.js `RIG_SECTIONS`). A section that does not
apply says so; it never looks different. In the editor it is **docked in the Rig's properties** (the right
dock: `mountRigWorkbenchPanel({ dock })`), open all the time, under the selection (a person's name and
health); its tab row is the Rig's only one (the stage's old tabs are gone from the bar). An agent's **own
sections** come after the shared ones, marked *its own:* (rig/rigWorkbench.js `OWN_SECTIONS`, `ownSections`):
a person's Agent · Looks · Body · Skills · Gear & loadout, a dog's or an animal's without Body; no other kind has
any. A person's Clips (the clips panel, the obstacle, Apply to all, Damage on click, ✋ Pull the cloth, ✏️ Edit the
clip) are under Animations, his hit zones (the zone, its radius, length and ×) under Hit zones (stage.js
`ownPaneFor`, `agentPaneOf`); a section opened by the stage itself (🌳 Skills…) opens it in the workbench
(`sectionOfAgentPane`). The workbench follows what is on the stage (rig/stage.js `benchItem`:
`human`, `dog`, `animal`, `dragon`, `phoenix`, `helicopter`, `car`, `jet`, `boat`, `rowBoat`, the
parts rig's kind, or a 📦 entry's id) and opens by itself for every kind that is not a person.
rig/rigBench.js draws and plays it on the stage.

- **A kind's own controls** (FEAT-170): the dragon's, phoenix's, helicopter's, a vehicle's and the
  parts rig's panes are no longer panes of their own: their controls sit under the workbench's
  sections (stage.js `ownPaneFor`: speed, flight, crew and the parts' clips under Animations; the
  table's sliders under Hit zones; the weapon, damage on click, revive or repair, the last hit and
  the parts' damage under Hit it), and go back to their pane when another section or kind comes (they
  are never out of the page). The acts stay in the outliner's Acts list, the same for every kind. A
  person's are the same way: his panes' controls in the workbench's sections and his own sections,
  the properties showing the workbench under his name.
- **Animations** (FEAT-171): the item's animations (＋, name, target, clip, ✕; ▶ and the transport: play,
  stop, scrub, speed, loop), then **🎥 Record from motion capture** — a video or a GIF of a person (the
  whole body in view), its name, the pose model (lite, full, heavy), mirror, ⏺ Record: tracked by MediaPipe
  (rig/videoMocapRun.js), retargeted onto his skeleton (rig/videoMocap.js), made his clip (stage.js
  `createFromVideo`, as + New animation › From a video does) and put in the item's animations; only for a
  person's skeleton, the others say why (`mocapWhyNot`: a dog's, the dragon's, a vehicle's) — then **🦴 Keys &
  IK**: the dragon's, the phoenix's, a dog's or an animal's bones on a timeline (rig/beastClipPanel.js: bake one of
  its moves into keys or start from it standing, drag its IK ends — feet, head, tail, wings —, turn a bone, key,
  play, save), its saved clips listed, each opened on the timeline (`api.open`); a person's: ✏️ Edit the clip
  (the clip shown, at the frame shown) and his own clips in the clip editor; a vehicle's moving parts are its
  joints (Skeleton & IK, `keysWhyNot`). Then its acts and its rig file.
- **Hit zones** (FEAT-172): one zone format (models/hitZones.js: id, name, box or sphere, centre and
  size in the item's frame, multiplier, hit points, effect: bleed, leak (oil or fuel), fire, smoke,
  break, slow, kill, with its amount, and the bone or part it is linked to). An item's zones are
  seeded from the simulation's fixed table (sim/zoneTables.js `defaultZones`: operator/rig.js's via
  models/humanZones.js, models/creatureZones.js, ai/dragon.js `DRAGON_ZONES`, ai/phoenix.js
  `PHOENIX_ZONES`, models/vehicleZones.js), else from its 📦 entry. Every change is saved with the
  item, on its rig definition (`fireSim.rigEvents`: `rigs[item].hitZones`, what its rig file
  carries) and on its 📦 entry, and put in force at once: `applyItemZones` writes the zones into the
  live table (multiplier, hit points, a box moved or resized, a zone added as a new part, one removed
  gone; null puts the table back), so every part of the simulation that reads the table hits them.
  A scene's start applies the saved ones (sim/createSimulation.js `applyStoredZones`). A person's
  wounds (sim/wounds.js `wound`) take the user's × over the table's and a changed zone's effect when
  its hit points run out (sim/itemZones.js `strikeZone`; `zoneEffect`: blood thrown and bleeding,
  his clothes alight, slowed, an arm useless, dead; a `zoneEffect` event); a zone the user added to a
  person or an animal is hit first (`extraZoneAt`, in its frame).
- **View** (FEAT-173): five switches, any mix, for every kind: the object (its meshes hidden: only
  the rest drawn), its skeleton (its bones; the dragon's spine; a kind without bones its parts'
  tree), its hit zones (the kind's own drawing, on its bones and pivots, and the zones added, drawn
  in its frame), its IK handles (the ends of its chains) and its physics parts (each part's box).
  **Follow** (FEAT-178), for every kind: the camera keeps its offset to it as it moves (the dragon's,
  the phoenix's and the helicopter's own Follow pressed with it). Whatever is on the stage, the view
  goes out as far as it is big and goes (stage.js `viewFit`): the orbit's limit at least 300 m, 40×
  its size and twice how far it went; the far plane and the fog kept beyond it as the camera pulls
  back (the dragon flown 200 m off no longer fades into the fog or past the far plane at 250 m).
- **Hit it** (FEAT-174): a weapon or force (fist, knife, rifle bullet, tank shell, fire, water),
  then a click on the item (the zone nearest the ray: stage.js `benchPick`) or a zone's 💥: the
  kind's own hit runs (the soldier's damage and fall, the dragon's wound and blood, a vehicle part's
  damage, fire, flat tyre or sinking, the helicopter's parts) and the zone's effect plays where the
  zone is (rig/rigBench.js: blood, oil or fuel running, fire with smoke, smoke, a linked part broken
  off and falling, a stagger, death), the blow pushes it, and the readout says what was hit, the
  damage, the hit points before and after and what followed. ↺ Reset to whole: the zones, the kind's
  own reset (revive, repair), the broken parts back, the effects out.
  **Splat** (FEAT-197, PLAN3 GT), on the human: a fluid (water, rain, puddle, mud, sand, blood, oil, fuel, wine,
  paint) or a throw as it is done (wineInFace, mudFall, bloodSpatter, bucket, sandKick, puddleStep), how much, how
  wide, paint's colour; Throw, or a click on him (the hit taken back to his bind pose: operator/traceFig.js
  `bindOfHit`); time × 0, 1, 10 or 60; Reset to clean; a readout each second of what is on him where (wet, mud,
  sand, stains by region and layer). His trace map (sim/traceMap.js) is drawn on his skin, clothes, hair and glasses
  as it soaks, runs, spreads, dries. The assistant's `splat` tool does the same (stage.js `__rigSplat`).
- **Physics & environment** (FEAT-179): where it is (land, sea, air, space, custom), gravity,
  buoyancy (on the sea the water's density, in the air its lift × its weight), wind, drag, the
  weather, and custom forces (a steady force, a push, a push down, a tow line; a hit pushes too).
  rig/rigBench.js moves the item's root (in a group of its own: its animation goes on inside): on the
  sea a hull of its size and mass floats by Archimedes (sim/buoyancy.js `makeBody`, `stepBody`, the
  waves of the weather), on land it stands on the ground under gravity and friction, in the air its
  lift holds it near where it flies and the wind and blows move it off, the wind of the weather with
  its gusts (sim/wind.js `gustAt`). The motor boat floats by Archimedes on the stage's sea (rig/
  vehicles.js `boat`, as the rowing boat does; it was a fixed bob), the workbench's wind on its side.
  The readout gives its offset, speed, roll, pitch, the wind and, afloat, its draft. The dragon, the
  phoenix and the helicopter fly by their own code, so the bench moves them in their own simulations
  (rig/flyerEnv.js, sim/flightEnv.js): their lift from their rig files' wingbeat or rotor clip against
  the gravity and the air set here (more gravity than their wings give, or in the air a lift share set
  down, and they sink to the ground; in space no lift and no wind, a push kept), the wind and its gusts
  against what their flight holds (a storm blows them off their line, to the stage's edge), a push, a
  hit, a tow; on the ground their feet's or skids' friction. The readout says how it flies (holds its
  line, blown, sinks, down; the lift it needs and gives), View › Forces draws each wing's or the
  rotor's lift through the beat, the wind on it and its weight.

### Rig files: every item's rig as a file (PLAN3 GR, FEAT-171, 175, 176)

An item's rig is a file, not code: **public/examples/rigs/<name>.rig.json**, attached to its 📦 library
object. The code in src/rig/ only drives it (rig/dragonStage.js plays the dragon's acts, rig/rigParts.js the
parts' pivots and clips, rig/doors.js the doors' rules, harbour/terminal.js the cranes…), reading its tables
through **src/rig/rigFiles.js**, which finds them by the folder's index, **public/examples/rigs/index.json**
(`{ kind: 'fireSim.rigIndex', version: 1, files: [name], items: { benchItem: 'file#rig' } }`: PLAN3 HH, R2): node
reads them from the disk, the page and its module workers fetch them before any driver starts, so the page and the
tests read the same. A new kind is a file and a line in the index, no code. A rig is named by data, `'file#rig'`
(`rigRef`); a scene object may name its own (`rig`, `driver` on the object: `sceneObjectRig`), else its model's
default (`MODELS[type].rig`), and the model's build gets it as `ctx.rig`; drivers register by name
(`registerRigDriver`, `rigDriver`).

**The format** (one for all, the rig events' own):

```json
{
  "kind": "fireSim.rigEvents", "version": 1, "note": "what it is",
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
- `tuning` (PLAN3 HH, R1): the kind's numbers, `{ key: { value, unit, min, max, step, note } }` or `key: value`
  (rig/rigTuning.js: `tuningOf(rig, defaults)`, `tuned(ref)` live, `setTuningValue`, `checkTuning`). The
  workbench's **Tuning** section edits them (clamped to the range, live on the drivers, saved with 💾). The tea cup
  (tea.rig.json, sim/tea.js `TEA`) and the gun rest (gun-rest.rig.json) are theirs. A kind whose code has several
  tables keeps them in its one rig as groups, `'<group>.<key>'` ("gun.gasV", "sail.canvas"): a driver reads its own
  with `tuned(ref, defaults, { group: 'gun' })` (the keys without the group's name; a table without a group reads
  the keys with no dot). The frigate (gun, sail, hull, damage, fire, battle, tactics, anchor, crew, rigging, yard),
  the submarine (sim, dyn, captain, torpedo), the dragon (plan, wing, snatch, blows, walls) and the phoenix (ai) are
  grouped; the kraken, the train (emu), the volcano, the feast and the drawbridge (doors.rig.json) plain (PLAN3 HH,
  WP-2 … WP-5).
- `animations`, `events`: as rig/rigEvents.js has them (the 🎬 Rig events pane).
- The driver's own tables: `acts` (the buttons: `{ id, name }` and flags, e.g. the dragon's `ground`, `evade`;
  the helicopter's `guns`, `crash`), `params` (sliders: label, min, max, value), `parts` (rigParts.js: hinge or
  slide on a pivot, limits, closed and open values, the mesh's node), `boarding` (the two-actor clips), `seat`,
  `joints`, `machine` (the terminal's sizes and times), `moves`, `subjects`, `clips` (the film camera), `looks`
  (the bikes' materials), `skeleton` (the workbench's).
- **Joints** (FEAT-176): `{ axis: 'x'|'y'|'z', type: 'hinge'|'slide', pivot, drive: 'a.path' or [paths: the first
  there], scale, offset, rest, min, max }`. `compileJoints(joints, nodes)` once, `jointsPose(list, state)` each frame
  (allocation-free: 600 joints in 0.015 ms): the bikes' steering, wheels and cranks, the rocket truck's launcher, the
  terminal's cranes and carriers, the car's wheels, the motor and row boats' outboard, oars, boom and tiller
  (boats.rig.json), the frigate's wheel, capstan, rudder, yards, boom, gaff and guns. A joint without a drive is left
  to its code (the bike's stand).
- **Core** (FEAT-203): the physics body of a vehicle or boat, `{ shape: chassis | hull | compound, …, material,
  damping, mass, centreOfMass, inertiaBox, friction, restitution, buoyant }` (physics/rigCore.js; car, heli, boats).

| File | Rigs | Driver |
|------|------|--------|
| dragon, phoenix, heli | the acts, sliders, weapons, the ground targets | rig/dragonStage.js, phoenixStage.js, heliStage.js |
| vehicles | the Rig stage's vehicles: names, cameras, the jet's flight | rig/vehicles.js |
| parts | car, suv, van, tank, helicopter, boat, jet, door, doorSliding, doorDouble, gate: parts, seats, boarding | rig/rigParts.js (partsRig.js draws them) |
| suv, tank, rocket-truck, motorcycle | their meshes' joints; the bikes' LOD and looks | the meshes in rig/, bikeKit.js |
| vehicle | the car's, tank's, row boat's interactions | rig/vehicleInteractions.js |
| doors | the castle gate, drawbridge, portcullis, glass and sliding doors | rig/doors.js |
| beasts | the animals' gaits, act times, legs | rig/beastClips.js |
| cranes | the ship-to-shore crane, the straddle carrier | harbour/terminal.js, render/terminal.js |
| film-camera | the head's joints, the moves, subjects, clips | cinema/rig.js |
| door, horse, ninja, health-crate, power-up | rig events examples | rig/rigEvents.js |
| human | the human figure: his attach points (`attach`: bone, at, rot), where worn objects hang (FEAT-198, operator/kitGear.js); his contacts (fist, foot, body) and the force clips of his strikes, kicks and shove (FEAT-201, sim/closeCombat.js); his digits, chains, hand poses, muscles and each bone's `lod` (FEAT-202, written by scripts/rigDigits.mjs); the Rig's human | operator/kitGear.js, sim/closeCombat.js, operator/figureDetail.js |

**Opening and saving them.** The 🎬 **Rig events** pane: **Rig file** — 📂 Open (each of its rigs an item to edit),
💾 Save (the items laid over the file, `withRigEdits`: kept in this browser, fireSim.rigFiles, and downloaded as
<name>.rig.json), 📄 Import… (a file from this computer), ↺ Built-in. The **workbench**'s Animations section has
the item's rig file (📂 Load from the file, 💾 Save the rig file), its acts (played on the stage), a transport for
an animation (▶, ■, scrub, ×speed, loop: FEAT-171), 🎥 Record from motion capture and 🦴 Keys & IK (above). Its **Skeleton & IK** edits the bones (name, parent, hinge or
slide, axis, pivot, limits) and IK chains (rig/rigSkeleton.js: `addBone`, `updateBone`, `removeBone`, `setIK`),
seeded from the file's joints or the entry's pivots; saved as the rig's `skeleton` and, in the file, its `joints`
(FEAT-175). Its **Weights** block paints a skinned figure's weights (rig/weightPaint.js, src/rig/skinWeights.js): a bone,
🖌 Paint (add, subtract, smooth, normalize; radius, strength) on the stage with the heat shown, Normalize, By nearness,
💾 Keep (into the rig file's `weights`: the points and their four bones). A library object whose rig file has a
`skeleton` (the bat: public/examples/rigs/bat.rig.json, 11 bones, its wings' IK, clips stand, spread, flap, glide,
fold) is skinned by it in the Rig and plays its file's `clips`. For the **human** (public/examples/rigs/human.rig.json, the bench item `human`) it also lists his
**attach points** (FEAT-198, PLAN3 GU): head, eyes, face, ears, neck, chest, back, belt, hips, each wrist, hand and
finger, thighs, feet, each a bone (or his head's frame), an offset (m) and a turn (°). An edit moves what every
figure wears there at once (`onAttach` → operator/kitGear.js `useAttachPoints`) and is saved into the file's
`attach` with 💾 Save the rig file (rig/attachPoints.js: `attachPoints`, `setAttachPoint`, `nearestPoint`). A file kept in the browser is played from the next load (the drivers read their tables when loaded);
put it in public/examples/rigs/ to make it the project's.

**Forces** (FEAT-201, PLAN3 GV). A rig's `contacts` (on a bone, a shape, an area, the mass behind it) and `forces`
(per clip: push, grip, pull and strike tracks keyed over time, a ram, a joint motor with its maximum torque) are the
physics' (sim/rigForces.js: [physics-and-sound.md](physics-and-sound.md#forces-from-a-rigs-animation-simrigforcesjs-plan3-gv-feat-201)).
The workbench's **Hit it › Forces** plays a clip against a test object (crate, container, man, brick wall, steel plate:
rig/rigForcesBench.js `startForcePreview` / `stepForcePreview`): an arrow per force at its contact on the stage
(rig/rigBench.js `drawForces`: its length the log of the force, its colour the pressure), the object pushed, held,
lifted or not by its mass and friction, a wall that holds or breaks in, a motor stalled by a heavy load, read out with
the peak force and pressure. Its contacts (bone, shape, size, area, mass) and the clip's tracks (contact or joint,
kind, direction, keys `t:value, …`) are edited there (`addContact`, `updateContact`, `addForceClip`, `addForceTrack`,
`updateForceTrack`, …) and saved with 💾 Save the rig file (`contacts` and `forces` are in `RIG_EDIT_KEYS`). Each arrow
now has its force in N (and the pressure) on a label beside it.

**Digits, muscles and the LOD per joint** (FEAT-202, PLAN3 HA; the engine: [people-and-ai.md](people-and-ai.md#digits-muscles-that-work-and-the-lod-per-joint-operatorfiguredetailjs-rigrigdetailjs-plan3-ha-feat-202)).
A rig's `digits`, `chains`, `poses`, `muscles` and `bones` are in `RIG_EDIT_KEYS`. **Skeleton & IK › Level of detail**
lists each bone, digit, chain and muscle with its `lod` (close, near, figure, crowd: the lowest rung it is on at) and
a chain's *whole to* (the rung down to which its pose is baked whole); a change is on every figure on the stage at
once (`onDetail` → stage.js `useDetail`: `fig.detailRig`) and saved with 💾 Save the rig file
(rig/rigDetail.js `detailItems`, `setDetailLod`). **View** has two more switches, off by default:
**Forces** (what acts on the item now while any clip plays or the sim runs: for the human operator/figureDetail.js
`forcesNow`, his clip's FEAT-201 tracks, the ground under each foot or its ball, what each hand carries or holds
him by; an arrow each, its length the force, its colour the pressure, a label with the N: rig/benchOverlays.js
`ViewForces`) and **LOD** (each bone and digit joint as a dot and each bone as a line coloured by the rung it is on
to: red close, orange near, blue figure, green crowd; dimmed what is off at the rung he is at; a legend with the
rung now, from the camera's distance as the ladder has it or **LOD preview** forced to a rung — the figures on the
stage take it, `bench.setLodForce`: rig/benchOverlays.js `ViewLod`). The assistant's `getRigDetail` (a rig's
digits, chains, poses, muscles and their lods; what is on at a rung) and `editRigDetail` (`setLod`, `setPose`:
a plan, applied with `apply: true` into the rig file) do the same (rig/rigDetail.js `rigDetailMethods`,
`rigDetailPlans`).

#### Layout: where things are on it (PLAN3 HH, R3)

A rig's `layout` (src/rig/rigLayout.js) says where things are on the kind, as data. Positions in metres, turns in
degrees (Euler XYZ, three.js's order), in the entry's `frame` (the host's when none).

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
  own data): `{ type, min, max, frame? }`; `layoutBoxes` / `layoutSpaces(rig, type, ctx)` give their bounds and
  corners in the host's frame.
- **tables**: offset tables, `{ along: [u], across?: [v], values }`; `offsetTable(rig, name)(u, v)` samples them,
  linear between stations, held at the ends.
- **parts**: `{ id, object (a library id: objects/libraryIds.js), into? (the host's part or piece it goes into),
  frame?, at?, rot?, scale? (a number or [x, y, z]), turn? (° about y), mirror? (a copy mirrored across the frame's
  plane, per axis named), flip? (a copy flipped about its own origin), repeat?, when?, show? ({ piece: condition }) }`.
  **repeat**: `{ axis, count, spacing, from? }`, `{ axis, at: [offsets] }`, `{ axis, count, from, to }`, or a list of
  them (a grid: one window per bay per storey). `layoutParts(rig, ctx)` gives each copy: its entry's fields, `show`
  decided, `matrix` (16 numbers, column-major: `Matrix4.fromArray`), `position`, `rotation` (radians), `scale`,
  and which copy (`i`: the repeat's index, [i, j] in a grid; `mirror`, `flip`: ±1 per axis).
- **Conditions** (`when`, `show`, on points, boxes and spaces too): `'flag'`, `'!flag'`, or the film script's
  conditions (cinema/filmScript.js `holdsCond`: `{ flag, is }`, `{ all }`, `{ any }`, `{ not }`) on the context the
  driver passes (`{ cabFront: true, bays: 4, storeys: 2 }`). A number written `"$name"` is the context's.
- **The building files' table** (`layout: [{ id, at, rot, scale, part }]` in a building's entry, models/buildingFile.js)
  reads as parts (`readParts`): `id` is the stored piece's object, `part` the building's part it goes into (`into`).
- **bounds** (optional): `{ min, max }`, its extent, which the sides' words read (else the union of its boxes, spaces,
  points and parts).
- `checkLayout(rig)` says what is wrong (no type, no frame, a table's rows). The train (train.rig.json, render/railTrain.js)
  is the example.

**Editing it by hand: the workbench's Layout section** (rig/rigWorkbenchPanel.js, the gizmos rig/layoutGizmos.js). Its
parts (each: its object, into, frame, at, rot, repeat's axis, count, spacing, from and to, a `$name` from its tuning or
the context, mirror and flip per axis, its condition), its points (by type, with an icon: seat, door, portal, hatch,
ladder, station, mount, spawn, ignite, heater, lookout, axle; their own fields as JSON), frames, boxes and spaces; ＋
Part (a library object, the part it goes into, a frame), ＋ Point (by type), ＋ frame / box / space. The **context**
field sets the flags and values the conditions read (`{"cabFront":true,"storeys":2}`, over its tuning's values). A point's
type, at, turn and frame have their own inputs, its other fields JSON. While the section is open the stage is the
item's alone (the stage's figures and props are put off the camera's layer, untouched, and come back after): its own
model when its parts go into it or it has none (a building to mark), its placed parts, framed by the camera the first
time; its frames as axes, its points as their icons, its boxes and spaces as wire
boxes, its parts as their placed copies (the library objects' models, read when first asked). A click picks one and marks its row in the
list (the row's ◎ picks it on the stage), the Rig's gizmo moves (✥) or turns (⟳) it, written back in its frame; Delete removes it. Every
change is one undo step (↶ ↷), is kept with the item, drawn again at once, and saved into the rig file with 💾.
`?mode=rig&wb=layout&wbItem=vehicles/rail/train-car` opens it on the train.

**The assistant** (its **layout** group, picked by words such as "every 2 m along the south wall", "both storeys",
"a seat at the bow", "an ignite point"): `getRigLayout { target? }` (no target: the workbench's item, else the list of layouts there are; a compact summary: frames, points by type, boxes,
spaces, parts with their copies, its bounds, its problems) and `editRigLayout { target, op, … }`: `addPart`,
`movePart`, `removePart`, `setRepeat`, `placeAlong` (part.object every `spacing` m along a `side`, centred, on
`storeys` storeys, facing out), `addPoint` (a type, at or `near`: a point, frame or room's name, or a side: bow,
stern, port, starboard, front, back, left, right, north (−z), south (+z), east (+x), west (−x), top; `by` a step from
there), `movePoint`, `removePoint`, `setItem` (a frame, point, box, space or table). `target` is a rig (`train#emu`)
or a building's library object (its entry.json `layout`, the old table read as parts); the edits are kept in the
rig items' store under the target (`train#emu`, `object:<id>`), one undo step each, and the workbench shows them.
The operations under both are rig/rigLayoutEdit.js's (`addPart`, `updatePart`, `removePart`, `setRepeat`,
`setItem`, `moveItem`, `placeAlong`, `spotOf`, `layoutBounds`, `layoutSummary`).

**Walking: an object operated by its file** (src/walk/rigOperate.js). A placed library object with a rig whose
events answer E: walking up and pressing E plays them (the door's handle turns and leaf swings, the agent's own
animation), leaves their result on you (the health crate +25, then it is gone), and a door of rig/doors.js plays by
its rules (a locked glass door wants its key). Their animations run with the walk (`o.pose[target].u`).


#### Routines: what it does by itself (PLAN3 HH, R4)

A rig file's `events` are its routine too (src/rig/rigRoutines.js): a small film played on the thing that has it, with
the film script's conditions and actions (cinema/filmScript.js `holdsCond`, `runActions`, `ACTIONS`), not a second set.

```
{ id, name, trigger, when, if?, do?: [action], once?, enabled }
  trigger  start | press | enterArea | signal        (as before)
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

The rig's actions are registered with the film script, so a film has them too. A driver: `R = rigRoutine(rig |
events, { self, ctx, host })` once per placed thing, `stepRoutine(R, dt, env)` each step (env: clock, keys,
signals, inArea, near(kind, r), value(path), the world's events) → the events fired; `host` does the actions that
are the driver's (`throw`, `act`, `effect`, `objects`). The example: the gun rest (gun-rest.rig.json's `fire`, a
timer every "$every" after "$firstShot" that throws a round; sim/gunRest.js fires it).

#### Munitions: what it fires, as data (PLAN3 HH, R5)

A rig file's `munitions` (src/rig/munitions.js): rounds, shells, rockets, missiles, torpedoes and bombs, named by
what fires them (`'gun-rest#gunRest/rifle'`) in place of their own tables. The kind and its reader only: the weapons,
vehicles and ships move their tables to it (WP-2, WP-3).

```
munitions: { <id>: {
  label, kind: round | shell | rocket | missile | torpedo | bomb,
  calibre (m), mass (kg), v0 (m/s), length?, speed? (a torpedo's run), range?, note?
  drag:        { cd, area? (m²; the calibre's disc), table?: [[mach, cd], …] }
  penetration: { mm, at? (m), table?: [[range m, mm], …], angle? (°) }
  warhead:     { type: ball | ap | apfsds | he | heat | frag | none, filler?, tnt? (kg), radius? (m),
                 fuse?: impact | proximity | delay | time, delay? (s) }
  motor:       { thrust (N), burn (s), propellant? (kg) }
  seeker:      { type: none | wire | laser | ir | radar | acoustic | wake, range?, fov?, turnRate? (°/s), lock? (s) }
} }
```

`munition('file#rig/id')` or `munition(rig, id)` (normalized; throws when it is not there), `munitionsOf(rig)`,
`allMunitions()` (every rig file's, by 'file#rig/id'), `checkMunition(m)`; what the data gives: `dragArea`,
`dragCd(m, mach)` (its table, linear, held at its ends), `dragDecel(m, v, rho, c)` (m/s²; water: rho 1000, c 1500),
`penetrationAt(m, range)`. The example: the gun rest's rifle round (gun-rest.rig.json).

### The editor's layout

One rule for every module (ui/panes.js `dockBoxes`, `MODULE_DOCKS`); the Rig's numbers and its overlay and
sculpt cases: rig/layout.js `RIG_LAYOUT`, `rigBoxes` (rig/stage.js's CSS is written from it):

- **one left dock**: the outliner (the figures, the acts; the hit zones in the Hit zones section),
  or the section's overlay in its place (the skill tree, the animations, the sculpt panel, a clip
  editor); its ✕ folds it to a tab (*Panes hidden and reinstated* below);
- **one right dock**: the properties, the active section's panel only; it folds to a tab too;
- **the stage's own tools** (the transport bar, the Force box) in one strip along the bottom between
  the docks, only in the sections that use them (Clips, a creature's or vehicle's acts); the docks
  never cover it;
- **read-outs** (FPS, the stats) in the bar's second row; the editor's hint line is off in the Rig;
- **one overlay at a time**: opening another closes the one shown, or, stacked (New animation from
  a skill), goes over it with **← Back**; Esc closes the top one;
- **the modules' lifecycle** (editor/topBar.js `setActive`, `own`; ui/overlay.js
  `setOverlayModule`, `setOverlaySection`): each overlay belongs to the module (Scene, Rig, Story)
  and section it was opened in. Switching module or section hides what belongs to the one left (its
  overlays, its panels: the stage's own are hidden with it) and brings it back as it was on return.
- **pickers**: Esc closes the top bar's picker; a module's stage loaded for a picker (the Story's
  storylines, opened from the Rig) stays hidden behind the active one (editor.js `showStages`);
- **forms** that would make the bar's row wrap open as popovers (Save as…: its name and group under
  its button; Enter saves, Esc closes);
- **sculpting**: the sculpt panel takes the left dock, the right dock folds away, the figure is
  framed in the free stage;
- the Force read-out takes contacts from clips **played** only: one held, scrubbed or stepped by the
  transport or an editor gives none (its parts jump between frames).

#### Panes hidden and reinstated (PLAN3 FY)

Every pane of every module folds away and comes back (ui/panes.js `registerPane`): the world editor's
outliner (#outliner) and properties (#props), the Terrain's panel (#terrainMode), the film pane (#filmPane) and the
movie's timeline (#moviePanel, at the bottom), the Rig's outliner and properties, the Groups' members and
properties, the Objects' outliner and properties, the Story's side panel, and the 🤖 Assistant (listed in every
module).

- **its ✕** (the pane's top right corner) folds it to a **slim tab at its edge** (its name written down it; at the
  bottom: across); the tab brings it back. The view takes the room: the Rig's, Groups' and Objects' stages move
  their docks' edges (`dockLOff` / `dockROff`: `DOCK_CSS_FOLD`, `DOCK_CSS_FOLD_R`) and frame the subject between
  the docks that are open (render/stageControls.js `frameBetweenDocks`, the boxes measured); the Story's board
  (a flex row) widens; Edit world's palette follows the outliner (`body.outlinerOff`).
- **▦ View** in the top bar (editor/topBar.js `drawView`): the active module's panes, a tick on each shown (a
  click hides or shows it; one not on the screen in this mode says so), **Hide all panes** (Tab) and **Reset
  layout** (all shown).
- **Tab** hides every pane of the module, Tab again brings back the ones that were open (`paneKey`, from
  editor.js `key`): not while typing in a field (Tab moves on there), not with Shift/Ctrl/Alt, not in Play,
  and not when the module has no pane on the screen (the key is then left alone). No other editor key used Tab.
- **Remembered per module** (localStorage `fireSim.panes`, in try/catch: without storage it works, unkept).
- **MCP**: `setPanes { module, show, hide, hideAll, reset }` (editor/assistantApi.js).

The layout test (test/panes.test.js) checks `dockBoxes` for every module's docks at 1280×720, 1366×768 and
1920×1080, each dock open or folded, with and without a strip: no two panels overlap, the view keeps 300 px and
takes what a fold frees; the Rig's own tests keep checking `rigBoxes`.

#### Folding in lists and hierarchies (PLAN3 FY)

One tree (ui/tree.js `mountTree`) and one folding rule for headings (`foldHeadings`):

- **Edit world's outliner** is a tree: 🌍 World first (its properties), then ⛰ World & ground, 🧍 People,
  👥 Groups (agent groups and composite groups, their members inside), 💡 Lights, 🎥 Cameras & film,
  ⌂ Places & rooms, 📦 Imported, then the objects by the palette's headings (editor.js `OUTLINER_CATS`,
  `outlinerCategory`); three or more of one kind in a branch get their own (*Window ×12*); what is inside an
  object stays under it. Its headings (Places, the notes) fold too.
- **The Groups' members** (by kind, ×n on each), **the Story's storylines** (their conversations, their nodes by
  kind), **the pickers** of the top bar (scenes and projects, agents, groups, objects by heading), **the palette**
  (+ Add: the library by category), **the Open dialog's** examples (by category when All is shown and nothing
  is searched), **the Rig's outliner** headings, the Groups' palette by kind.
- The properties' lil-gui folders open or closed as they were, per kind of object (`rememberFolders`).
- A branch's ▸/▾ folds it; **Alt-click** folds it and every branch under it; ⊞ / ⊟ unfold or fold all; the
  **selected item unfolds its parents**; in a focused tree **↑ ↓** move over the rows shown, **→** unfolds (then
  goes in), **←** folds (then goes to the parent), Home / End, Enter. Folds are kept per list
  (localStorage `fireSim.folds`).

#### The Story board's menus (PLAN3 FY)

The Story's top bar keeps the story's file actions (New story, ⤓ Export, ⤒ Import, ▶ Run); the board's own
actions are on it (ui/contextMenu.js, the one context menu any board or list can use; story/boardOps.js the
actions as plain functions):

- **right-click the board**: + Scene / Moment / Ending / Talk *here*, Paste, Select all, Fit view, 💬
  Conversations…, Undo, Redo;
- **right-click a node**: ✚ Connect from here… (then click the node it leads to), ✎ Edit, Duplicate, Copy, Set
  as start (the Start leads there at once), ▶ Play from here (editor.js: the run begun at that node),
  💬 Edit the conversation (a talk), Delete;
- **right-click a choice**: ✎ Edit condition and effects, ⇄ Reverse, Delete;
- **drag a node's ● handle** (shown on hover) to another node: a choice between them (a dashed line follows the
  mouse, the target lit);
- **keys** (not while typing, not under an overlay): Delete / Backspace the selection, Ctrl+D duplicate, Ctrl+A
  select all, Ctrl+C / Ctrl+V, Esc (a connection left, then the selection), Ctrl+Z / Ctrl+Y (Ctrl+Shift+Z):
  undo and redo, one step per action (a drag, a field changed, a menu action: `storyHistory`);
- Shift- or Ctrl-click selects more than one; they are dragged together;
- a hint line along the board's foot says what the mouse can do (and, connecting, where the choice goes).

#### The Groups: speed, the camera, members by drag and drop (PLAN3 FY)

- **Speed**: a slider in the Groups (spacing, facing) used to build the preview world and its figures anew on
  every input event: 349 ms an event for the starlings, 42 ms for the deer, 421 ms for the fire team (headless
  Chrome on the laptop, 20 events each). Now a change that keeps the members only moves the figures
  (groups/stage.js `relayout`), changes are laid out once a frame, and the members' list is drawn again only
  when the members change: about 11, 16 and 16 ms an event, a frame after one 40, 36 and 42 ms (was 366, 52 and
  444). The stage's loop stops when the module is left (0 frames drawn while hidden, before and after).
- **The camera** is the Rig's (render/stageControls.js `stageOrbit`: left drag turns, right drag pans, the wheel
  zooms, the same damping and limits; the Objects' the same with the brush's left button); framed between the
  docks that are open.
- **Members by drag and drop**: the Members section is a palette (the library's agents by kind, the species by
  kind; searched; each kind folding); a tile dragged onto the members' list or onto the stage adds one (on the
  stage: at the nearest place of the formation, the members' order split there); a click adds one at the end;
  a member dragged out of the list, or picked and Delete, is taken out; a kind's **×n** sets the count of a big
  herd or flock at once; one undo step each (Ctrl+Z, Ctrl+Y). The group's data are as before (`members`:
  `{ agent | species, count }`), so the MCP's `editGroup` works on them unchanged.

#### Panes resized and moved (PLAN3 GA)

ui/panes.js, the one module for every pane (FY's folding is unchanged):

- **Resized**: the inner edge of a docked pane (a left pane's right edge, a right pane's left, a bottom pane's
  top; a floating pane's lower right corner) is a handle: the gap beside it lights orange as the mouse comes
  over it (`edgeAt`, a hit test over the panes' boxes, so a pane that scrolls needs no handle element of its own,
  and a scrollbar keeps its few pixels). Dragged, the size is kept between `PANE_SIZE` (180–640 px a side;
  110 px to half the window at the bottom) and so that the view keeps `VIEW_MIN` (360 × 220 px): both side docks
  shrink in proportion when they would not leave it (`fitDocks`). A double-click on the edge: its size as it was.
- **Moved**: the **⠿** beside a pane's ✕ (or its heading: an h3 / h4 / .head / .title at its top) dragged: the
  drop zones show (a band along the left, right and bottom edges; the middle of every other docked pane: *Tab
  with …*); dropped elsewhere it **floats** where it was let go (a shadow, over the view, its corner resizes
  it). Esc while dragging: left where it was. A click on the ⠿: the same as a menu (Dock left / right / at the
  bottom, Float, Tab with …, Size as it was, Place as it was, Hide). A pane may say where it can go
  (`registerPane(el, { sides })`): the movie's timeline at the bottom or floating; the Story's side panel left,
  right or floating (it is a flex child, `flow`: its order and width set, not a fixed box).
- **Two panes on one edge** stack (each an equal share of its height; side by side at the bottom; a folded one
  its tab); **tabbed together** they share one place, a row of tabs along its top (`showTab`), the others
  `paneAway`. `paneLayout(w, h, panes)` is the rule as numbers (the boxes, the docks' sizes, the view).
- **The rest follows**: a module whose panes are where they were and as wide is left to its CSS (nothing
  changes for it); once a pane of an edge is moved or resized, that edge's panes are placed by `paneLayout`
  (inline styles) and their parent (the stage's root; the body for the world editor) gets `--dockL`, `--dockR`,
  `--dockB` (not important: the Rig's overlay and sculpting still win, `!important` there). The stages' strips
  (the transport, the Force box) sit between them and above a bottom dock (`bottom: var(--dockB, 8px)`), the
  Rig's read-out after the left dock, Edit world's palette beside the outliner wherever it is; the view is
  framed between the docks measured (render/stageControls.js `docksOver`: a floating pane frames nothing, a
  bottom one lifts the picture; the Rig's own `viewFrame` uses it now). Window resized, a module entered
  (topBar `setActive` → `layoutPanes`), a pane shown or hidden: laid out again.
- **Remembered per module** (localStorage `fireSim.paneLayout`: `{ module: { id: { side, size, group, active,
  order, float } } }`, the folds still in `fireSim.panes`); **▦ View → Reset layout** clears both for the module.
- **MCP**: `setPanes` takes `dock { id: left | right | bottom | float | with:<pane> }` and `size { id: px | null }`
  too, and answers each pane's side and size.

Tests (test/panes.test.js): every module's docks at 1280×720, 1366×768 and 1920×1080 with its docks at their
smallest, largest, too small and too large (each open or folded; no strip, the smallest, a too-tall one): no
two panels overlap, the view keeps `VIEW_MIN`, a side dock stays in its bounds; `paneLayout` (stacked, tabbed,
a bottom dock between the side docks, floating, folded) at the three sizes; a pane resized, moved, tabbed,
floated, kept across a reload, Reset; the drop zones.

#### The Story board's zoom and pan (PLAN3 GA)

The board has a view of its own (story/boardOps.js `fitView`, `zoomView`, `panView`; story/storyPage.js its
viewBox): **fitted** to the story (as before: no node under the side panel, never larger than 1:1) until it is
zoomed or panned, then kept per story while the page is open.

- **Zoom**: the wheel, about the mouse (the point under it stays); a trackpad's pinch (Ctrl+wheel) in finer
  steps; **+ / −**, **0** fits (`Zoom to fit`); the − % + ⤢ box at the board's lower right; the board's menu
  (Zoom to fit, in, out). 15 % to 300 %.
- **Pan**: drag the empty board (a click without a drag still clears the selection), the middle button or
  **Space** held anywhere (over nodes too), Shift+wheel across.
- **Box select**: **Shift+drag** on the empty board (Shift-click on a node still adds it): the nodes the box meets
  are added to the selection (`nodesInBox`). Shift was free on the empty board; Ctrl-drag stays free.
- **The minimap** (zoomed or panned only): the story's nodes and the part in view; click or drag in it to go there.
- Everything on the board works at any zoom: the menus' "here" (`boardAt`: the screen's matrix), a node
  dragged (by the zoom), drag-to-connect (the dashed line in the board's units).

#### Groups: members moved on the stage, the first pick (PLAN3 GA)

- **A member moved**: its figure on the stage (picked by its place on the screen, its feet or its middle, so a
  flock aloft is picked as a herd is; not while the preview plays) dragged onto another's place: the two change
  places in the formation (`panel.swapMembers`: the members' runs split and joined again, `mergeRuns`); an
  orange ring at the one taken, a blue one where it would go; a click picks it in the list. One undo step; the
  list follows. No formation keeps a member's own offset (`formationSlots` places them in order), so a move is
  a swap. The list's right-click menu: ★ Make the leader, a place forward or back, Undo, Take out.
- **The first pick**: measured in headless Chrome (1366×768, `first.mjs`: the longest frame from the pick till 4 s
  after, `st.timing`). What it costs is the stage's shader programs compiled the first time (the Groups' stage
  is the editor stage's own WebGL context: no program of the world's view is shared), and that depends on
  Chrome's program cache: warm (the programs compiled once before in that profile), the starlings' pick's
  longest frame is 183 ms, the deer's 150–333, the fire team's 0.5–0.6 s (13 s once, its men's programs
  not in the cache yet);
  half warm 4.7–5.5 s; on an empty profile 60–75 s, before and after alike (FY's 3.9 s was one of these).
  The figures are now made **a few a frame** (`BUILD_MS` 12: one of each kind the first frame, twice as many
  the next while the frame has time; the men by their own pool): no frame spends more than ~25 ms making
  them, the starlings all in by 0.2–0.6 s, the deer by 0.12–0.23 s (a frame of 58–91 ms for the first deer:
  its first beast); the renderers get one stable view of the preview world (`sliceOf`; a new one each frame
  had made the men's pool and the apes anew every frame). The background compile (render/asyncCompile.js
  through render/stage.js `compileAsync`) was tried: on a cold cache it moved the stop from the module's
  opening to the pick (59 s) instead of shortening it (the stand-ins' own small programs waited behind the
  big ones in ANGLE's queue) and left the home ring's lines out for ~10 s; it stays opt-in
  (`?groupsAsync=1`). Compiling the programs ahead for real needs the stage and the world to share programs
  (one context) or a program cache warmed at the editor's start: [FEAT-71](../plans/features-plan.md).
- **The outliner's menu** (Edit world, ui/contextMenu.js): right-click an object: ✎ Rename… (its name in the
  outliner, `ob.label`, kept in the scene; empty: its kind's again; one undo step), Duplicate, ⌖ Focus (the
  view turned to it, close: its box), ⇥ Into the one above / ⇤ Out (what it is in: the outliner's grouping),
  Delete. Hide / show is not there: an object is voxels in the sim (FEAT-70).

**Swords in both hands** (operator/rig.js): a knight's longsword or a samurai's katana is held in
both hands: *Sword: on guard* (`swordGuard`, chūdan), *cut* (`swordCut`: over the shoulder and down
across) and *thrust* (`swordThrust`: off a lunge), and walking, running, crouching and jumping at
the ready (`walk_s`, `run_s`, `crouch_s`, `jump_s`); with a sword in hand his idle, aim and guard
clips become the guard and his stabs the cut (`SWORD_AS`), and the knights and samurai fight with
them (ai/soldier.js). In the animations' Blades group, needing a sword.

**👥 Groups: squads…** (the Agent section; the squad designer's place now): opens the 👥 Groups module,
where squads, patrols and crews of the library's agents are made, named and placed (see
[*Groups*](#groups-the--groups-module)). Outside the editor (the Rig's page on its own) the button is still
the old **🪖 Squad designer…** overlay (rig/agentPanel.js `squadDesigner`).

In Edit world, a squad's men have 🌳 Skill tree… and 🎬 Clips… (the same overlays over the
view).

Tests: test/rigAgents.test.js (the presets, the picker by kind, new / duplicate / rename / delete,
an agent picked onto the figure and autosaved, clips added to a skill node per agent and per kind,
the modules' lifecycle, the layout rule's boxes at 1280×720 and 1920×1080) and test/rigOverlay.test.js
(with a DOM stand-in, test/fakeDom.js: the tree in the stage beside the figure, a skill's card, learnt
and shown; the hit zones drawn over the body; the animation cards, a card played; clips ruled out with their reason; an
agent's kind, skills and gear deciding its clips; looks on the figure; the sections per agent, every
kind; the squad designer; a sword in both hands; the stand-ins sitting and climbing before the
figures load).

### The animation editor (✏️ Edit on a clip)

The clips stay what operator/rig.js makes them (pose functions sampled into the mixer's tracks);
the editor lays **adjustments** over them, one agent's way of playing them. **✏️ Edit** on a card in
🎬 Open clips opens it on that clip (rig/overlays.js `openAnimEditor`, editor/animEditor.js
`mountAnimEditor`), docked down the left like the other overlays, the figure playing the clip live
beside it at the editor's time.

| Section | What it sets |
| --- | --- |
| **Timing** | its length (s) and speed (the period shown: length / speed); plays as the clip does, looping or once; ease in/out of the whole clip (slow at its ends, quicker between, the period the same); blend in and blend out (the cross-fade when it starts from another clip, and when another starts from it; "as called" leaves the caller's) |
| **Preview** | ▶/⏸, the frame rate (1/24, 1/30, 1/60 s, or stepped), ◀ ▶ (and the arrow keys; space plays) a frame at a time, a scrub timeline; the time, frame and clip phase shown |
| **Bones** | a bone from the list, or clicked on the figure (a ring marks it): its **amplitude** (its motion about its mean over the clip, 0 holds it there, 2 doubles it) and its **rotation** x, y, z at the time shown: moving a slider keys it there (◆ Key here, ✕ Key); its three **curves** under it, the keys as dots (a click goes to one), the time as a line |
| **Root** | the hips' height, the lean (at the spine) and the sway, keyed the same way, with their curves |
| **IK** | per hand and foot, on what the clip has it (`clipInfo`: the weapon, a target such as the wheel or a hold, the ground, the pedals): its **target** moved (cm, figure space), its **weight** (the clip's limb ↔ the solved one), the **elbow or knee** as the clip bends it or pointed, its **reach** (of the limb's length; "out of reach by" shown); **targets on the figure** as balls (orange in use) to drag with a gizmo; **lock the feet** to the ground (a walk: each foot held where it was set down while it is down), with how fast the clip's feet slide while down |
| **Compare** | before / after: the clip as made, a see-through ghost over him at the same moment |
| **Save** | for **him** (his `anim`, kept with him in the agent library) or for **everyone deployed as** his archetype (`loadAnimSets` / `saveAnimSets`, beside the library); ↺ Reset (as made; for the archetype too when that is chosen); ⤓ Export and ⤒ Import (JSON) |

**How it is played** (operator/animAdjust.js; operator/rig.js `OperatorFigure.setAnimAdjust`): an
adjustment set is `{ clip: { length, speed, loop, ease, blendIn, blendOut, bones: { bone: { amp,
keys: [[phase, x, y, z]] } }, root: [[phase, height, lean, sway]], ik: { handL|handR|footL|footR:
{ w, off, pole, reach } }, footLock } }`, kept normalized (`normalizeAdjust`; what changes nothing
is left out: `cleanSet`). Each clip's is compiled once (`compileAdjust`: the keys, Catmull-Rom
between them and round the end on a loop, into tables over the phase; the ease's rate over the
phase) and laid over the mixer's pose each frame by the figure's `AdjustLayer`, without
allocating: amplitude about the bone's mean over the clip, the keyed rotation in the bone's own
frame, the root, then the IK (two bones to the moved target, the pole or the clip's own bend,
clamped to the reach, blended by the weight) and the foot lock. The bones it changed are put back
as the mixer left them before the next mixer update (the mixer writes a bone only when its clip
moves it), so nothing accumulates; while a clip fades into another, both adjustments go on by their
weights. Length and speed set the action's time scale (the clip's own seconds kept, so its events,
a grenade's release, a knife's grip, stay where they are in it); the ease changes it through the
clip. **A figure without adjustments is not touched**: one null check a frame. With them: the
test's bound is under 1 ms a frame for a figure, the heap steady over a few thousand frames (no
finer figure was recorded).

**Where it is played**: in the Rig, the selected man's figure (his own over his archetype's); in
the world, an agent's `anim` (ai/agents.js `normalizeAgent`, `animOf`) goes into his squad's men
(`agentToMan`, `squadFromAgents(design, { animSets })`: the archetype's folded in, so the scene
stands on its own), onto the man (models/squad.js → models/voxelizer.js `animAdjust`) and onto his
figure (render/enemies.js `adjustFigure`, as his looks are).

Tests: test/animAdjust.test.js (length and speed set the period, the ease keeps it; looping or once;
blend in and out; a rotation key turns the bone at its phase and is interpolated between keys;
amplitude doubles or holds the motion; an IK offset puts the hand on the spot within a centimetre,
half the weight half way, the pole turns the elbow, the reach limits it; the foot lock keeps a foot
planted during stance where it would slide; reset gives the clip back exactly; the set round-trips
through the agent library and the archetype sets into a squad, the world's man and his figure; the
preview clock's rates and steps; compiled once, cheap a frame), test/animEditor.test.js (✏️ Edit on
a card; every control of the editor on its adjustment).

### New animations (+ New animation)

**+ New animation** heads the animations overlay (and is in both editors). The form
(editor/clipEditor.js `mountNewClip`) asks for its **name** (its id: `c_` and the name, e.g.
`c_palmStrike`), its **label** and **group** (one of the animations' groups, or a new one: its
cards get a group of their own), and what it **starts from**:

- **blank**: the rest pose (operator/rig.js `_rest`: standing, the weapon slung, the arms down),
  its length and loop or once set there;
- **a duplicate** of a clip: that clip plays under its keys (its base), at its length;
- **a recording** of a clip: its poses sampled into keys over the rest pose (eight over it,
  ai/customAnims.js `recordFrom`), to change as one likes.

Its editor (`mountClipEditor`, rig/overlays.js `openClipEditor`, the figure live beside it):

| Section | What it sets |
| --- | --- |
| **Clip** | its label and group; length; looping or once; blend in and out |
| **Preview** | as the animation editor's (rates, ◀ ▶, scrub), the keys (◆) and events (⚔ ♪ ➶ 👣) marked under the timeline (a click goes there); **onion skin**: the poses at the keys before and after the time shown as two ghosts (rig/animGhost.js `poseAt`) |
| **Bones** | the whole body: per bone x, y, z (±180°) at the time shown, keyed there; its curves |
| **Root** | the hips moved (x, y, z m) and turned (pitch, turn, roll) keyed over the clip: jumps, rolls, steps (the figure's `adjLayer.rootMotion` says where it has the body now, for whoever moves him) |
| **IK** | per hand and foot, a point (figure space) and a weight keyed: 📌 Pin it here (where it is now: snap the limb to its target at this key), Let go here (weight 0), the point's sliders; its ball on the figure dragged keys it at the time shown |
| **Pose tools** | ⇆ mirror the pose here (left for right: the arms' and legs' keys swapped, the spine's turn and roll and the root's sideways reversed, the IK points across) or the whole clip; ⧉ copy the pose, 📋 paste it at another time |
| **Events** | at the time shown: a **sound**, a **hit window** (its end, damage, reach, where it lands, hand or foot), a **release** (a throw), a **footstep** |
| **Needs** | what he must have in his hands (anything, empty hands, a long gun, a pistol, a sword, a knife, a bow, a spear, the flame gun, a hand torch: ai/customReg.js `HANDS`) and which kinds play it (human, dog, animal, vehicle) |
| **In the skill tree** | a node for it in a discipline that is there (its tier, cost in points, the nodes it needs first) or in a **new discipline** made here (its name, icon, colour: drawn in that colour in the tree) |
| **Save** | 💾 into the library (in this browser, in use at once), 🗑 delete, ⤓ export / ⤒ import: the agents, the archetypes' adjustments and the clips and disciplines as one JSON (`exportAll` / `importAll`) |

**In use** (ai/customAnims.js `installCustom`, run at start by main.js and the Rig, and again on
each save): its label among the animations' (operator/rig.js `LABELS`, `ONCE` for a clip played
once); its card in its group (editor/animations.js `animationGroups`; `clipAllowed`: the kind, what
is in his hands, and its node: "needs Palm strike" for a man who has not learnt it); its node in
`DISCIPLINES`, `NODES` and `ACT_NODE` (ai/skills.js: `can` / `knows`, `presetTree` for an archetype
whose disciplines hold it, its cost in `treePoints`); a new discipline in `DISCIPLINE_KEYS` and the
tree; what it needs in his hands in ai/weapons.js's rules. The figure plays it on its base clip with
its keys compiled into the same tables as the adjustments (operator/animAdjust.js `compileCustom`:
bones, root6, keyed IK, events), with no allocation a frame; its events go to `onClipEvent(ev,
figure)`, a release to `onRelease` (as a grenade's), and while a hit window is open `hitWindow` is it.

The same format carries clips made in code: the frigate's crew's (src/ship/crewClips.js
`customClipDefs`: haul, belay, climb, lay out, the capstan, the gun drill… with their root and IK
keys and their acts as sound events) are installed by render/frigateCrew.js in the group **Ship**,
so the animation editor and this editor show and adjust them beside the rest
([Vehicles: the frigate's crew](vehicles.md#the-frigates-crew-srcshipcrewjs-srcshipcrewclipsjs-renderfrigatecrewjs)).

**What the AI does with it, on its own**:

| Use | Automatic? |
| --- | --- |
| A clip with a **hit window**: a melee move (ai/melee.js `MELEE[id]`: kind strike, its hit time, window, reach, damage, stun, zone). A man fighting hand to hand (ai/soldier.js through `pickMelee`) picks it when the foe is in its reach and he has learnt its node; `resolveMelee` lands it for its damage | yes |
| Played in the Rig and on the world's figures wherever something sets it as a man's clip (`e.anim`), and in a scene's men: by its id | yes |
| An emote while idle, a signal, a throw thrown by the AI | no hook yet: the clip plays when told; its release event says when |

**Stored and missing**: the library is kept under `fireSim.customAnims`; a scene keeps only clip ids,
so a world opened where the library lacks one plays **idle** for it, with one warning in the console
("operator: no clip c_… (a custom animation not in this library): idle instead"). Stand-ins and crowd figures (render/enemies.js `standIns`) show the
built-in pose of its group (`fallbackClip`: Moving walks, Close combat a jab, …; else idle).

Tests: test/customAnims.test.js (from blank and from a duplicate; recorded; keys interpolate; the
root moves and turns the body; an IK key puts the hand on its point; mirroring a pose and a whole
clip, copy and paste; events at their times, a hit window registering a melee hit, the AI picking
it; placed in kung-fu and in a new discipline (drawn in the tree), learnt and played, not learnt
and not; needs in the hands and kinds; round-trip through export, import and the browser's store;
a missing clip played as idle with one warning; the stand-ins' fallback), test/clipEditor.test.js
(the form and every section of the editor).

### Editing any clip in the Rig (the transport, the Clips folder, Save / Save as)

Every clip the selected man plays in the Rig, built-in or custom, can be paused and edited at a
frame (rig/clipTransport.js, rig/stage.js `TR`, editor/clipEditor.js, ai/customAnims.js):

- **The transport bar** (the bottom middle of the stage, above the hint line): ▶ / ⏸ (**Space**),
  ◀ ▶| a frame back and on (**←** **→**), the scrub, the time and the frame (`0.44 / 0.85 s · 13/26`),
  the frame a step goes (1/24, 1/30, 1/60 s), the speed (×0.1 to ×2), ⟲ loop (off: it stops on its
  last frame; on: a once clip plays again), 〰 Paths, and what plays with its mark (**● overridden**:
  a built-in edited and saved; **● edited, not saved**). It follows him while he plays; paused,
  stepped or scrubbed, he is **held** at the transport's time (`TransportClock`: exact, not snapped to
  a frame, so pausing holds the very pose he was in), a parkour act's root on its path there too
  (the stage gives his update no time and poses him: `trHold`).
- **Edit at the paused frame** (the **✏️ Edit the clip** folder under the Clips section, on the right):
  the clip editor's Bones, Root and IK sections (clipEditor.js `mountClipEditor` with `sections`,
  `keys: false`, `keyAt`). A bone is picked in the list or by a click on him; it is turned with
  its x, y, z fields or with the **rotate gizmo** put on it (a TransformControls on a proxy: the
  turn keyed over what the clip has there). The hand and foot balls are dragged (keyed where they are
  let go) or **📌 pinned here**; the root moved and turned with its six fields. **〰 Paths**: the paths
  of the hands (yellow, orange) and feet (blue, green) over the whole clip, drawn as lines (sampled
  a frame each when the clip is taken up and again after each edit, playing or held; the built-in's
  beside an edited copy's, faint and dashed).
- **A built-in clip** is edited as **a copy over it** (`overrideClip`: its base the built-in itself,
  no keys, so it plays exactly as the built-in): the first edit puts the copy in use (`OVERRIDE[id]`,
  operator/rig.js plays it in the built-in's place) and keys the change at the frame shown. Its keys
  are laid over the generated motion (not a resampling of it, so nothing of the built-in is lost: its
  weapon variants, its root path, its hands planted), and each is set with `keyLocal`: where there is
  no key within a span either side (about a quarter of a second, 4–20 % of the clip: `spanFor`) one is
  put there holding the curve as it was, so the edit eases in and out and the rest of the clip stays
  as it was. A pinned hand or foot is at weight 0 at those holds. A custom clip is edited itself (its
  keys set as its own editor sets them).
- **Save / Save as / Revert** (the Rig's second row, after the section buttons):
  - **💾 Save** a built-in's copy: it **overrides the built-in everywhere it is played** (the Rig,
    Play, the agents, the movies: every OperatorFigure plays `OVERRIDE[id]` for `id`); the cards mark
    it as edited. A custom clip: kept.
  - **Save as…**: a new animation with a **name** and a **group** (`saveAsClip`): in the cards, the
    skill tree like any custom clip; a built-in's copy keeps the built-in as its base.
  - **↺ Revert to original**: the saved copy (and an edit not saved) dropped: the built-in as made.
  - Edits not saved are dropped when the Rig is left (the world plays what is saved).
- **Persisted** as the custom clips are: the library in the browser (`fireSim.customAnims`, now
  `{ clips, disciplines, overrides }`) and in the library export (⤓ Export: `exportAll` / `importAll`),
  and **into the project** (below).
- **One transport for all three**: the docked editors (✏️ Edit on a card: timing, amplitude, IK
  offsets per man or archetype; the new-animation editor) are played by the same bar and clock
  (`transport: true` on editor/animEditor.js and editor/clipEditor.js: their Preview keeps only the
  time read-out, the keys' and events' marks and the onion skin; Space and the arrows are the bar's).

#### Undo and redo, and the keys several at once

- **↶ ↷** on the bar's first row, **Ctrl+Z** and **Ctrl+Y** (or Ctrl+Shift+Z) undo and redo each edit
  of the clip shown (rig/clipHistory.js `ClipHistory`, one per clip): a gizmo's drag or a slider's run
  is one step (changes within 350 ms of each other, cut where the drag is let go), the clip put back in
  the very object that is played; a bake is a step too. Saving, Save as and Revert start it afresh.
  (The docked editors' own edits are not on it.)
- **Keys** (a section of the Clips folder and of the new-animation editor): every key time over the
  bones, the root and the IK on one line; a click picks one, Ctrl or Shift picks more, All, None. The
  picked are moved a frame earlier or later (◀ ▶), copied and pasted at the time shown (every
  channel's keys at those times, with their spacing), deleted, or scaled in time about the first
  (×0.8 quicker, ×1.25 slower) (`moveKeys`, `copyKeys` / `pasteKeys`, `deleteKeys`, `scaleKeys`).

#### The whole motion: the base line, and Bake to keys

- An edited copy is keys laid over the built-in, so its keys are only the changes. The curves show
  the **built-in's own motion under them**: a faint dashed line (its bones' turns from the rest pose,
  its hips' move: ai/customAnims.js `sampleBase` from the clip the figure plays for his weapon), the
  keyed curve over it as the whole (the built-in's turn with the key's added). On the stage the
  hands' and feet's **paths** have the built-in's beside them, faint and dashed (sampled with the copy
  out of use, once per clip and obstacle height).
- **⤓ Bake to keys** (the Save row): the whole clip recorded into keys over the rest pose (`bakeClip`:
  at 12 a second, 8..96 samples, each bone's turn rest⁻¹ · built-in · its key, the root the hips' move
  plus the root keys; the IK pins and events kept; `base: '_rest'`, `baked: <id>`), so it can be
  retimed as a whole (the Keys section). A baked copy is keyed with plain keys (no ease-in span). What
  is not keys: the built-in's other tracks (the weapon's, the fingers') and what is laid over it at
  run time (planted hands); a parkour act keeps its root path by its `act`.

#### Into the project's data (src/data/clips.js)

- **src/data/clips.js** holds the animations shipped with the game: `export default { kind:
  'fireSim.clips', version, clips, disciplines, overrides }`. The boot's `installCustom` lays it under
  the browser's own library (`shippedLibrary`, `mergeLibraries`: the browser's edit of the same clip
  wins). Revert on a built-in the project ships an edit of goes back to that edit.
- **⇪ To the project** (the Save row) puts the animations saved in this browser into it, over what
  is there (`projectLibrary`):
  - with the dev server's save on, `node scripts/serve.mjs [port] --dev-save` (or `FIRESIM_DEV_SAVE=1`):
    `POST /__dev/clips` writes **src/data/clips.js and nothing else** (scripts/clipData.mjs), only from
    this machine (a loopback address, the Host localhost or 127.0.0.1, the Origin this server), JSON of at
    most 8 MB, normalized as the game loads it. Off by default (`GET /__dev/clips` says whether it is on);
  - otherwise **clips.json** is downloaded: `node scripts/clips.mjs merge clips.json` puts it in
    (also any ⤓ Export of the library; `--only id,id` for some of them). `node scripts/clips.mjs list`
    shows what is shipped, `remove <id> …` takes one out.
  - Commit src/data/clips.js like any source file.

#### Where the overrides are played

- Every OperatorFigure (the Rig, Play, the agents, the movies, the frigate's near crew, the boats' crews)
  plays `OVERRIDE[id]` for `id`.
- The far crowd and the stand-ins (render/crowdFigures.js: the instanced low-poly figures of
  render/enemies.js `standIns`, render/cityLife.js, the frigate's far seamen, the submarine's crew)
  have no clips: their walk is a swing in the vertex shader. Where the walk or the run is overridden
  they walk as it does: ai/crowdGait.js `gaitOf` measures the override's thigh swing (the built-in's
  pose with the copy's keys over it) against the built-in's and its period against the built-in's, and
  CrowdFigures scales its swing and stride rate by them (`CROWD_GAIT`, read at each `begin()`). Their
  other poses (seated, climbing, lying) are as before.
- **A Save-as of a parkour act** (or a duplicate or recording of one) keeps its move (`act`: ai/
  customAnims.js `parkourMoveOf`): the Rig carries it along the act's root path over its obstacle at the
  Obstacle slider's height, its feet fitted as the act's are (operator/rig.js `fitParkour`).
- **The parkour feet at the Obstacle slider's ends**: the clips' feet are laid out over the move's
  nominal obstacle; the root rises by the obstacle's own height, so where one foot is on the floor and
  the other on the top (the step and side vaults' step up and down) one was a few cm off. The figure is
  told the obstacle (`fig.pkFit = { kind, geo, clip }`: the Rig's stage, render/enemies.js for the AI's
  men) and each foot is put back where it belongs (its height in the obstacle's frame stretched from
  the nominal top to this one: within 10 cm of the floor as it was, within 10 cm of the top or above
  up or down by the difference, between in proportion), the leg reaching it; the thigh and shin are put
  back at the next update. The vaults' soles are now within 1.5 cm of the top at every height
  (test/parkourObstacles.test.js; it was 6 cm at the ends).

#### Seeing the moves: the skeleton and the flow (rig/motionViz.js)

- **🦴 Skeleton** (the bar): off, over the body, the body ghosted (a see-through material), or the
  skeleton alone (the body hidden), playing or paused; the bone picked in orange, the rest pale blue.
  On whatever the Rig shows: a human's bones (`figureSkeleton`: the squad's members too), any skinned
  object (`boneSkeleton`), the dragon's chains (`chainSkeleton` over ai/dragon.js `dragonZones`: the
  head, neck, body, tail, wings and legs; on the dragon the bar shows only this). The dog and the other
  animals are not on the Rig's stage yet; once they are, with bones, `boneSkeleton` draws them.
- **The flow of the moves**, from the clip sampled once (a frame each, 12..96, when it is taken up and
  again after each edit, held or playing: `samplesFrom`; built by `FlowViz.update` only when that key
  changes, shown each frame by switching what is visible):
  - **Trails** of the chosen joints (the hands, feet, head, pelvis, the weapon's muzzle: the
    "〰 The flow of the moves" folder under the Clips folder), coloured by speed (blue slow, green,
    yellow, red at 5 m/s), a tick across them at each frame and a longer white one at each key;
  - **Onion**: the whole skeleton a few frames before (blue) and after (orange) the one shown,
    fading (how many each side, every how many frames);
  - **Strobe**: the skeleton at every Nth frame along the root path: a vault as one picture;
  - **➶** the velocity of the picked bone (or the joint chosen) where it is now.
  A parkour act is sampled in the world (along its path); a clip played in place in his frame (the
  flow goes with him).
- The bar sits above the editor's hint line however many lines it wraps to (`stackBottom`, measured
  now and then).

Tests: test/clipTransport.test.js (the clock: exact pause, a frame's step, loop or held at the end,
the speed; the bar's buttons, keys, scrub, read-out and marks; undo and redo by button and key; the
skeleton and flow toggles, the dragon's skeleton-only bar, the flow's options; above the hint; the Save
row's states, Save-as form, bake and to the project), test/clipOverride.test.js (the copy plays as the
built-in until keyed; a key at a frame changes the pose there and not away from it; a pinned foot on
its point at its frame only; saved in the browser and the export, installed in the built-in's place for
every figure, reverted; saved as a new animation with its name and group), test/clipHistory.test.js
(undo and redo, a drag one step, the same object; the keys moved, deleted, scaled, copied and pasted),
test/clipShip.test.js (a bake plays as the edited clip and as the built-in did; the project file read,
written, merged and installed under the browser's; the crowd's walk as an overridden walk; a parkour
Save-as carried along the act's path), test/motionViz.test.js (the skeleton over a human, a skinned
object and the dragon, the picked bone, ghosted and hidden and put back; the flow built once per clip or
edit, the trails' ticks and colours, onion and strobe frames, the arrow), test/clipEditor.test.js (the
editor on the one transport, the Keys section, the base line in the curves),
test/parkourObstacles.test.js (the feet at every height).

#### The soundtrack of a clip (🔊: editor/soundtrackPanel.js, audio/cues.js)

- **🔊 Soundtrack (sounds, music)**, a folder under the Clips folder (and in the parts' pane, below):
  the clip shown on the transport, a strip its length with each cue a mark at its time (♪; a music
  track ♫ on a lane of its own, as long as it plays), the time shown as a line; a click on a mark
  goes there. Under it a row per cue:
  - what it plays: a **sound of the library** (synthesised, audio/cueSounds.js, by group: Doors (the
    latch and swing, a hinge creaking, a slam, a sliding door's run and thud, a hatch's clang, a
    gate's motor), Vehicles (the engine's starter and idle, a seat, water on the hull), Steps (on the
    ground, on steel, a ladder's rung, a knock on wood), Effects (splash, whoosh, thump, glass, a
    shot), Music (tension, march, calm: beds of chords)), or a **file imported** with the clip;
  - its **time** (s; ◆ to the time shown), **volume** (0–2), **loop** (again and again to the clip's
    end, or for its length), its **length** (a loop's or a music bed's; empty: to the end), ▶ to hear
    it, ✕ to take it out; a music track's name.
- **+ Sound here** (the library's sound picked, at the time shown), **+ Music track** (a bed and its
  name, from the time shown to the end), **⤒ Import audio…** (a file of one's own, at most 1.5 MB,
  kept with the clip as a data URL in its `audio`; "as music" puts it on the music lane).
- **Saved with the clip**: a cue is `{ t, sound | file, volume, loop, dur, music, track }` in the
  clip's `cues` (ai/customAnims.js `normalizeClip`; a clip with none has no `cues`). A built-in's edit
  is its override's, so it goes with **💾 Save** (and Revert) like the keys, into the browser's
  library, the export and **⇪ To the project**; a custom clip's with its own save. The parts' clips
  keep theirs in their own library (below).
- **Played** wherever the clip is: the figure passes them as it plays (operator/rig.js `clipEvents`
  → audio/cues.js `fireCues`: each once, round the end of a looping clip, none while held), to the
  sink set by the page (audio/cues.js `setCueSink`): in the Rig the Force box's sound (rig/stage.js:
  pressing ▶ on a clip with cues turns the sound on), in Play and the films the walk's SoundScape
  (walk/walk.js). Heard by how far the man is from the camera (full within 6 m, none past 80 m).
  The parts' clips and the world's getting in and out fire theirs the same way (sim/boarding.js).

### Vehicle parts, doors and getting in and out (🚪 Parts: rig/partsRig.js, rig/rigParts.js)

The Rig's object **Vehicle parts, doors & boarding** (or **🚪 Parts & boarding…** in a vehicle's Acts
section) puts a vehicle or a door on the stage with its moving parts rigged. Its section, **Parts,
clips & sound**:

- **Rig**: a car, an SUV, a van, a tank, the helicopter, a boat, the jet; a door (hinged), a sliding
  door, a double door, a barrier gate.
- **Parts**: each on its **pivot**, about its **axis** (the vehicle's frame: x forward, y up, z to
  its right), within its **limits** (rad for a hinge, shown in °; m for a slide). Where the mesh has
  the part it is that part (the car's front doors, the SUV's four doors, bonnet and tailgate, the
  helicopter's sliding doors, the jet's canopy on a hinge at its back edge); where it has none a
  panel is put on (the car's back doors, boot and bonnet; the van's cab doors, sliding door, rear
  doors, loading ramp, bonnet; the tank's commander's and loader's hatches on its turret's roof, the
  driver's sliding hatch; the boat's gunwale step, stern ladder, cabin door; a door's leaf, a double
  door's two, the barrier's arm). A slider moves one (held at its limits); its limits are two fields
  (kept: rig/rigParts.js `partDef` lays them over the rig's).
- **Clips**: each part's **open** and **close** (`car.doorFL.open`, …, with their sound), and the
  **two-actor** clips (👥: a person and the part together): the car's and SUV's *open the door, step
  in, sit, close* and *open, step out, close* (`car.getIn`, `car.getOut`; the times are the ones
  sim/occupants.js had in code), the van's through its sliding door, the tank's *up onto the hull,
  open the hatch, climb in, close it* and out, the helicopter's *slide the door back, up on the skid,
  in, sit, slide it shut* and out, the boat's *over the side by the gunwale step* and back ashore,
  and *from the water up the ladder*. Played on the **one transport** (Space, ←, →, the scrub): the
  person is the Rig's figure playing his clips at their phases (carEnter, crouch, tankHatch, boatSit…).
- **Editing** (paused at a time): a part's slider **keys** it there (its openness 0..1 between shut
  and open, eased between keys); the person's line is three channels keyed the same way: **in** (0 at
  his stand outside the door or side, 1 in the seat), **up** (m over that line: a climb), **turn**
  (0 facing in, 1 along the vehicle, 2 facing out); his clip from that time (a name). **✕ Keys
  here** takes the keys at the time out. A track `@door` (`@hatch`) is the door of the seat being got
  into (`doorFor`: its side, front or back, the van's sliding door for its back, the tank's hatch).
- **💾 Save clip** keeps it (the browser: `fireSim.partClips`, `{ clips, limits }`), over the built-in;
  **↺ Revert** back to it. **The world plays it so**: the AI and you getting in and out
  (sim/boarding.js, [vehicles.md](vehicles.md#getting-in-and-out-by-the-rigged-clips-plan3-da)), the
  world's doors and gates (below).
- **The world's doors and gates** (render/doors.js, render/gates.js): a door opens and shuts by its
  rig's open and close clip (rig/rigParts.js `doorSwing`: from where it is, eased, its creak cued
  where it stands), a hinged leaf swung, a sliding one (a prim's `doorRig: 'sliding'`) run along its
  width; a barrier's arm rises by the gate's clip at the sim's progress (`gateOpenness`: sim/gates.js
  still decides when it is passable).

Tests: test/rigParts.test.js (every part's pivot, axis and limits, its value and transform within
them; each kind on the Rig's stage, a part beyond its limits held there, the meshes' own parts used; a
clip keyed at a time within the limits; every boarding clip leaves the person seated (or outside) and
the door, hatch or step shut; a clip edited and saved in the Rig is the one played; the doors' swing
and the gate's arm by their clips), test/rigBoardAI.test.js (the squad gets into a boat by its clip:
each man the clip's time, over the side and seated, the step out and back; an edited clip's length
taken), test/soundtrack.test.js (cues at their times, once, round a loop, none held; a figure's custom
clip and an override sounding; the boarding clips' door, steps and slam at their times; saved with
custom clips, overrides, their files and the parts' clips; the panel: add, time, volume, loop, music,
import, take out).

## Groups (the 👥 Groups module)

The user's words: *"The menu should also allow for grouping of agents and saving these as flocks,
herds, patrols... which can be given a name and used throughout the world editor then."*

The top bar's **👥 Groups: <name> ▾**, after the Rig, makes **named groups of agents** (ai/groups.js),
kept in a library beside the agents' (localStorage `fireSim.groups`, normalized, loaded and saved as
the agents are; seeded once with the presets; exported and imported as JSON with their agents'
definitions in them).

**The picker** (editor/editor.js `groupsMenu`) lists the groups under three headings: **Squads,
patrols and crews**; **Flocks, herds and packs**; **Schools and troops**. Then **+ New group…** (its
name, its kind, what it starts from: blank, a preset of that kind, a copy of one in the library:
src/groups/panel.js `openNewGroup`), **Duplicate**, **Rename…**, **Delete…** of the group picked
(a scene that holds it keeps its copy), and **+ Place** it. The group picked is kept for the next
visit (`fireSim.group`) and shown in the bar. Placed (src/editor/editor.js `placeGroup`; a squad, an
object the same), it is the object selected in Edit world and the properties panel shows its own
settings (selected before the rebuild that shows the panel: before, it was selected after, and the
panel kept the World and Weather settings; browser check round 5).

**A group** (`normalizeGroup`):

- its **name**, **kind** (squad, patrol, crew, flock, herd, pack, school, troop), **side** (friend:
  blue, yours; enemy: red; neutral: nobody's), a squad's **call sign**, notes;
- its **members**: agents of the library with counts (humans, dogs, animals, vehicles), or species
  with counts (`GROUP_SPECIES`: every animal of models/animal.js and a new **starling**; a new **grey
  wolf** and a sheepdog, run as dogs; gorillas and chimpanzees; the schooling fish). The first is the
  leader;
- its **formation** (`formationSlots`): a line, a wedge, a column, a circle, a loose herd, a flock
  cloud (in the air for birds); its spacing and facing;
- its **behaviour**: squad tactics (the squad's tree, ai/squadSkills.js, and its threat), a patrol
  route with posts and waits (in order: loop, back and forth, one way), a crew's vehicle, flocking
  (separation, alignment, cohesion, a wander target, speed), grazing and moving on, following the
  leader, holding; fleeing from threats (alarmed at, calm again at) on any of them;
- its **home area**: a radius or a polygon.

**The presets** (`GROUP_PRESETS`): a fire team (an officer, two riflemen, a medic in a wedge), a
two-man sniper team, a guard patrol of 3 on a square route with two posts, a jeep crew, a flock of 40
starlings, a red deer herd, a sheep flock with its dog, a wolf pack in file, a sardine school, a
gorilla troop.

**The stage** (src/groups/stage.js; the panels src/groups/panel.js), by the editor's layout rule: the
members in the left dock (★ the leader), the section's panel in the right dock, the sections in the
bar's second row (**Members · Formation · Behaviour · Home area · Place**), the view framed between
the docks: the group on a patch of ground in its formation, drawn by the world's own renderers
(render/enemies.js, dogs.js, animals.js, apes.js; a school as small darts over sand under water),
its home area (yellow) and a patrol's route (blue, its posts orange) on the ground. In Behaviour a
strip along the bottom: **▶ Preview** plays the behaviour there (ai/groupBehaviour.js: boids for a
flock or a school; grazing a step at a time, head down, the goal moved on; the others keeping their
places behind a wandering or patrolling leader), **⏸**, **↺ Reset**, **⚠ Threat** (one comes near:
a herd runs from it together, a flock wheels away). Every change is autosaved to the group. The
preview's little world carries what the renderers read of a sim World beside its members
(ai/groupBehaviour.js `emptyGround`: no events, an empty voxel grid over flat ground at y = 0, the
collider's floor): without it the men's full figures threw every frame (render/enemies.js reads
`world.events` and the voxels its ragdolls and lights fall on), the view froze on the first group and
Place failed in the flush on its way out. A renderer that still fails is said once and stops neither
the panel nor the view (src/groups/stage.js `drawGroupMembers`).
Members holds the squad designer's part (the library's agents with counts, by kind), Behaviour its
tactics' cards; the Rig's Agent section has **👥 Groups: squads…** to come here.

**Used everywhere:**

- **Edit world**: *+ Add › From Groups* (or *Place* in the module, or *+ Place* in the picker) puts the
  group in the scene as **one object** (models/agentGroup.js) that expands into its members when the
  world is built, in its formation: its men a squad of their own (the squad AI, its tactics, side, call
  sign; a patrol on its route, a crew boarding its vehicle), its dogs (at a squad's heel; a pack
  ranging round; a herd's dog guarding it), its animals one herd or flock (sim/herds.js grazing and
  flight; birds lifting off together), its apes a troop (sim/apes.js), its fish a school
  (sim/seaLife.js, `schoolKinds`), its vehicles children beside it. A patrol's route is the object's
  patrol path: drawn and edited with **◇ Patrols** (editor/patrolPanel.js). Its properties have
  **👥 Open the group in Groups**.
- **Play** runs them (the world's AIs, as above). Every member carries the group's name (`group`).
- **The Story** names a group: a choice's condition **A group (👥 Groups)**: `{ group: 'Guard patrol',
  state: 'dead' | 'down' | 'asleep' | 'alerted' | 'seen' | 'fled' | 'joined' | 'alive', count? }`
  (story/story.js `groupState`, fed by story/runner.js; the agent statuses, one list: `story/agentStatus.js`).
- **Saved scenes** keep the group by its id with a copy of its definition, its agents' own in it
  (`params.groupId`, `params.def`): the scene loads without the library.
- `?mode=groups&group=<id>` opens the module on a group.

Tests: test/groups.test.js (the library's new / duplicate / rename / delete, seeding, export and import;
the ten presets, each its own; the formations; a group placed: its members in formation, a squad of
their own, the patrol on its route, a crew's vehicle, a herd, a flock aloft, a pack, a school, a troop,
into a built world; a flock flocking (cohesion, separation, alignment over the steps); a herd grazing,
moving on and fleeing together; a patrol walking its route and waiting at its posts; the Story's group
condition; the lifecycle Groups → Rig → Story → Scene → Groups bringing its panels and overlays back;
the new group dialog; the layout rule at 1280×720 and 1920×1080), test/groupsStage.test.js (every preset
drawn by the stage's renderers, the men as full figures, frame after frame, played and with a threat;
the patrol's route; switching groups and sections; Place through the panel's flush), test/topBar.test.js
(the four modules).

## Objects (the 📦 Objects module)

The user's words: *"for designing new objects, import, export of objects via sculpting or
images/pointcloud to 3d; which can be given a name and used throughout the world editor then."*

The top bar's **📦 Objects: <name> ▾**, after the Groups, is the model library (below) promoted to a
module of its own: its objects are **named**, kept in the browser's model store (IndexedDB:
editor/modelStore.js), exported as files, placed in Edit world and named by the Rig and the Story.
An object is a library entry (models/modelLibrary.js) whose source says how it came:

- **designed**: sculpted from a primitive or a voxel block, cut and joined with booleans, painted;
- **scan**: a photogrammetry mesh or a point cloud meshed in the browser;
- **photo**: a photo made into a relief, or its silhouette extruded or lathed;
- **imported**: a 3D file as it came (glTF / GLB, OBJ, FBX, STL, PLY), set up as before.

A designed object (a scan, a photo) is kept as a `.glb` the module writes itself (objects/glb.js: a
primitive per region, its sim material in the material's `extras`, the photo as its texture, the
photo also kept beside it): the world draws it as any imported model and builds its voxels from its
shape; its mesh is read back to sculpt more (objects/library.js `loadDesign`). An imported file can be
sculpted too: its parts become regions, each keeping its colour map and the uv (objects/textures.js: a glTF material's image by the
loader's associations, an OBJ's `map_Kd`, a file of the name the texture gives, else the image the loader decoded; a glTF's v turned to
run up the image), carried through sculpting (each vertex keeps its uv, a split edge's twins their own), booleans and joins, and kept in
the `.glb` written (a texture a region, `extras.regionMap`); it becomes designed, but stays listed and
labelled under *Imported files* (its entry's `design.imported`, the file it came from).

**Sharp edges.** The object is sculpted welded (one vertex where faces meet), but drawn with its normals split at edges sharper than its
**crease angle** (Shape › Sharp edges, 35° by default, 0–180: 180 smooth everywhere; kept as the entry's `design.crease`): a box's faces
flat, a boolean's rim clean (objects/design.js `creasedMesh`: each corner takes the faces round its place turning less than the angle
from its own, area-weighted; a corner whose normal differs gets a vertex of its own, its uv and colour copied). On the stage (a dab moves
the split vertices from the welded ones, `userData.src`), in the `.glb` and OBJ written and so in the placed object; read back to sculpt,
the twins are welded again (`weldExact`: where they agree in place, uv, colour and base).

**The picker** (editor/editor.js `objectsMenu`): a search (name, tags, heading, a part's material),
the objects under their headings (Designed, Scans and point clouds, From photos, Imported files, or an
entry's own *Heading* from Physics), **+ New object…** (its name, then a primitive, a voxel block, a 3D
file, a scan or a photo: src/objects/panel.js `openNewObject`), **Duplicate**, **Rename…**,
**Delete…** of the object picked and **+ Place** it. The object picked is kept for the next visit
(`fireEditor.object`) and shown in the bar. Edit world's model library overlay has **📦 Objects…**
(the module) and a **📦** on each of your models (it opens there); its *Place* and *Edit* work as
before.

**LOD (levels of detail)** (objects/lod.js, Objects › **LOD**): an object can keep simpler mesh files (`lod1.glb`, `lod2.glb`, …) with `entry.lod = { thresholds, levels }`. **Generate** makes two levels by quadric decimation (objects/decimate.js, PLAN3 GQ: about 50% and 20% of the faces, each from the one before, regions and uv kept; vertex clustering where it cannot reach the count); **Preview** buttons show each level on the stage; each threshold is the screen size in pixels of the object's radius where that level takes over. The world renderer (render/statue.js `applyLod`) loads a level when needed and switches by that screen size, using `render/lod.js` (`pickLevel`). Collision, shape, hit zones, pieces, rig and physics stay those of the full model. Library files carry the entry's LOD data and files.

**Levels defined up front** (FEAT-199, PLAN3 GS): each level keeps its recipe in the entry — `method` (`LOD_METHODS`: decimate { ratio of the level it is made from }, quad remesh { faces }, voxel remesh { voxel m }, billboard { planes: crossed cards }, hand-made, an imported file), `params`, `from` (the level it is made from, 0 the full mesh), `drop` (connected bits smaller than this share of its size dropped: buttons, straps), `materials` (at most this many, the rest merged into the nearest in colour), `locked` and `stale`; an older entry reads as decimate at its old ratios (`normalizeLodSpec`). objects/lodMake.js makes a level (`makeLevelMesh`); objects/library.js `saveLod(store, id, { levels | count, thresholds, remake })` makes them, `remakeLod` after an edit of the full mesh (the unlocked made again, the locked kept and marked stale), `saveLevelMesh` a level given by hand, `importLevelFile` one from a file, `setLevelRecipe` one recipe changed. In the Objects outliner a **Levels** node lists LOD 0 (full), LOD 1, …: faces, method, screen size, an eye (shown on the stage) and a lock; picking a level makes it the mesh being edited (its own undo; saved to its file as hand-made, locked); the LOD tab sets each level's method, parameters, source, dropped bits, materials, lock, screen size, **Edit it**, **Import a file…**, **+ Level** and **Make again**. An edit of the full mesh no longer drops the levels: once saved, they are made again a moment later (not while it is being changed). The library objects' levels are code (objects/exampleLevels.js `EXAMPLE_LEVELS`), made and checked by `node scripts/codeObjects.mjs [--check]`.

**The files are the source** (FEAT-200, PLAN3 GZ): an object no code makes any more is its folder (public/library/objects/<id>/), edited in the Objects module and saved to the project; the world reads it with render/fileModels.js (`fileModel(id)`: its entry, its .glb and levels read without three.js' loader, so node reads them too; `pieceGeometry(model, pieces, { level, at, only, except })`: its pieces' triangles in their colours per vertex, about a joint, a region a level dropped taken from the level before; `cachedPieceGeometry` shared by every drawing). `node scripts/codeObjects.mjs --check` checks such an object as a file (objects/fileCheck.js: its entry reads, its files are there, its main file a mesh, its pieces' regions and its rig's parts real, each level's file a mesh, in the index) instead of comparing it with code; `node scripts/codeObjects.mjs` leaves it as it is. So far: the STS crane, the straddle carrier, the wind turbine and the radio mast.

**The library in folders** (PLAN3 HC): `public/library/objects/<category>/[<subcategory>/]<name>/`, each object's id
its path there (`vehicles/road/suv`, `kit/headgear/hat`, `nature/trees/oak`, `creatures/animals/dog-shepherd`), two deep
at most: vehicles (road, military, air, rail, two-wheel, siege), ships (ships, boats, parts), creatures (animals,
birds, sea, insects, fantasy, humans), buildings (and parts: doors, gates, walls), furniture, props (lights, signs,
containers, village, city, range, pickups), machines (harbour, energy, comms), nature (trees, plants, rocks), kit
(weapons, shields, armour, garments, headgear, jewellery, tools), scans and imported (the user's own).
`public/library/layout.json` is the one source: the folders and their names, and every old id (the flat
`example-<thing>` ones, a user's own with its random end) with its id now. `node scripts/libraryLayout.mjs` (`--dry`,
`--check`) places every object by it (one it does not know, by its entry's tags: `folderFor`), moves the folders
(git mv), rewrites the old ids in the repo's text files, the entries and the index, writes
src/objects/libraryAliases.js and removes `public/examples/objects/`; it does nothing when it is done, so it is run
again after a merge that brings objects or ids of the old kind. src/objects/libraryIds.js: `resolveObjectId` (an old
id → its id now), `libraryId(name)` (code names an object by its plain name: `libraryId('hat')`, the kit's, the
animals', the trees'), `renameObjectIds` (a scene file's), `objectFolder`, `folderLabel` (Vehicles › Road). An old id
still works: the registry (models/modelLibrary.js `getEntry`), the files (render/fileModels.js `fileModel`), this
browser's library (editor/modelStore.js `get`, `files`; objects/projectLibrary.js `migrateOldIds` moves the objects
it kept under an old id to their ids, as edited, before the project's are loaded), a scene file
(editor/sceneFile.js `readSceneFile`) and the rig files (rig/rigFiles.js `rigsOfObject`). File › **Open…** shows
the objects as a tree: a heading per top folder, folding its sub-folders' headings, a chip per top folder
(editor/openDialog.js); its *Examples* are the project's library itself (editor/libraryFileMenu.js `libraryIndex`:
an object opened from there is its entry as a file, its `.glb` named by url).

**Creatures as objects** (src/objects/creatures.js). File › **Open…** › *yours* (and the picker's **🐾
Creatures: dogs, animals, a human…**) lists, after your objects and read-only, every dog breed, every animal
species and a human under *Creatures: dogs / animals / people* (editor/libraryFileMenu.js `objectCreatures`,
`creatureCard`), the same ones the Rig and the Groups pick from. **Open** on a dog or an animal makes it an
object of yours once (`saveCreatureObject`): its figure as the world builds it (render/dogs.js `buildDog`,
render/animals.js `buildAnimal`, at rest; the fur's shells and what is hidden left out) baked into a designed
`.glb` (objects/library.js `saveDesign`) under the heading *Creatures* (`design.creature`: its pick), its feet
at 0, its head towards +z, its parts the figure's own as regions (Body, Neck, Head, Leg LF…, Tail; one a part
and colour; skin, its teeth and claws bone); a four-legged one also **rigged** (objects/rigFit.js
`fitQuadruped`, moving as a horse, cattle, a sheep or, for a dog, a cat, a fox, a hare, a deer: `creatureLike`),
so placed it is an animal with it as its body. It is then an object like any other: sculpted, re-skinned
(materials, layers), given parts and physics. Opened again, the object made from it opens (the card says
*Made an object: …*); **＋ New copy** makes another. **↗ Open in 🦴 Rig** opens it on its stand-in (rig/objects.js
`rigTargetForCreature`). A human's figure needs the Rig's sculpt assets (operator/rig.js), so his card opens the
Rig. (A source and not a stage of its own: the Objects stage edits library entries, and the Rig already shows the
creature live; Open turning it into an entry keeps one way to edit both.)

**The stage** (src/objects/stage.js; the panels src/objects/panel.js), by the editor's layout rule:
the object, its size and faces and its **regions** in the left dock (the one painted ★), the section's
panel in the right dock, the sections in the bar's second row (**Shape · Edit · Sculpt · Materials ·
Textures & UV · Physics · Import/Export · Place**), the view framed between the docks: the object on a
floor with a 10 cm grid. **View** (a menu over the stage, or **Z** then **1–8**; remembered,
`fireSim.objects.view`; src/objects/stageTools.js): shaded, wireframe, shaded + wireframe, x-ray, flat
colours per region, normals, clay (a matcap), uv checker. The left button sculpts or paints on the object (in Sculpt and Materials), picks in Edit; a left drag off it turns the view (as in the Rig and the Groups), the right pans, the
middle and the wheel zoom; Shift smooths, Ctrl turns push into pull (mask into unmask, inflate
into pinch); Ctrl+Z / Ctrl+Y undo and redo. The brush is a ring on the surface (its mirror fainter).
Every change is saved a moment later (its `.glb`, its shape, its picture; `rev` bumped so the world's
drawn mesh is read again).

- **Shape**: start again from a **box, sphere, cylinder, cone, torus, capsule or plane** (1 m, welded,
  enough faces to sculpt) or a **voxel block** (8 × 8 × 8 faces a side); **booleans**: add, subtract or
  intersect another primitive of a size, its middle at x, y, z (objects/csg.js: a BSP of both meshes'
  polygons after Evan Wallace's csg.js; no CSG library was in node_modules; a cut's walls are a region
  of their own). Only the faces near the other's box enter the BSP (a face wholly outside it is outside
  the other's solid: kept or dropped by the operation at once), so a 7 840-face sphere is cut in 43 ms
  (834 ms whole) and a 45 696-face one in 158 ms; the BSP's clipping is iterative (a convex mesh's tree is
  a chain as deep as its faces). Where one surface comes nowhere near the other's box (one inside the
  other, or apart) a ray from one of its points decides inside or out (`insideMesh`: an empty tree was
  taken as all outside, so a box added inside a sphere kept its walls inside, PLAN3 FZ). The result is
  welded within the BSP's tolerance (`weldNear`) and its T-junctions split (`closeSeams`): watertight.
  It runs in a worker (objects/csg.worker.js, `booleanAsync`) with its
  progress in the status; changed meanwhile, the object keeps its edit and the boolean is dropped. The
  tool has its middle, a turn (x, y, z °) and a size; with **Show it first** it is a ghost (green add,
  red subtract, yellow intersect) that follows the mouse on the surface, turned to it (grid snap), its
  result computed live in the worker (a coarser tool while it moves, in full at rest) and drawn in the
  object's place; a click or Enter applies it (one undo step), G / R / S its gizmo (X / Y / Z), Esc.
  **Remesh** (PLAN3 GQ, FEAT-144; objects/remesh.js, in a worker: objects/remesh.worker.js, `remeshAsync`): a new
  surface for a sculpted, scanned or generated mesh, by **Method**:
  - **Voxel** (objects/voxelRemesh.js) at a voxel size (m; the faces it will make shown): a signed distance on a
    grid, its zero by marching cubes: closed and welded whatever came in (open, crossing, inside out, hollow; the
    outside is a flood from the grid's border, so only the outer skin is kept, filled). Its regions from the
    nearest face of the original, colours too; a new smart uv; with **Bake a normal map** the original's detail.
  - **Quads** (objects/quadRemesh.js) at a face count: isotropic remeshing (split, collapse, flip, smooth, on the
    original or a voxel copy of it) with a 4-way cross field along the sharp edges (**Sharp edges kept over**)
    and the curvature, the vertices drawn onto the field's lattice, then triangles paired into quads (about
    80–90 % quads, the rest triangles; **All quads** splits each once more). **Symmetric**: the +x half
    remeshed and mirrored. Its regions, colours and pieces carried over; a new uv with the original's look
    baked into it (objects/bake.js: the normal map, by default, and each slot's image).
  - **Decimate** (objects/decimate.js) to a face count: quadric edge collapses, uv seams and region borders
    kept (the LOD's levels too).
  **Preview** shows it in the object's place with its wire (light blue: the quads' edges), the counts and time in
  the status, nothing changed; **Apply** makes it the object's mesh, one undo step (the pieces' faces remapped);
  **Cancel**, another object or another section drops it.
- **Parts for rigging** (PLAN3 GS, FEAT-181; objects/rigPrep.js, the outliner's **Pieces** and **Rig from its
  parts**): every rigged thing — a palm, a tank, a ship, a car, a pirate — goes the same way from an object to a
  rigged item to a group. Its parts are separated: **⋔** by a piece splits it into its connected parts
  (`separatePiece`: the frigate's Guns into 36 guns, her Masts into each section, her Fore sails into each sail),
  numbered the way they spread; **Separate plant** splits a plant of one merged mesh (the TRELLIS palm) by its
  shape (`separatePlant`: its trunk followed up from the ground, each height's points near the axis of the one
  below, until the slice widens into the crown; the crown in six fronds by their direction, the sectors turned to
  cut where the fewest triangles are). Each piece is then said what it is for its rig (its select; a piece's
  `rig.use`, objects/partPhysics.js `PART_USES`, else `useOfPart` from its name, role and tags): **rigid**
  (goes with what it is on: a hull, a gun's carriage, a tank's tracks), **pivot** (a wheel, a cannon, a turret, a
  rudder, a yard, a door), **cloth** (a sail, a flag, a garment's cape), **line** (a cord, a shroud, a stay),
  **bend** (a trunk, a mast), **flutter** (leaves, fronds), **hang** (fruit), **garment** (worn), **gear**
  (carried). The roles gained chassis, turret, gun, rudder, yard, line, garment and gear, and a **character**
  kind (body, garment, gear, hair). **Prepare rig** (`prepareRig`): a root `body` at its base; for what bends a
  chain of 2–4 bones up its long way with an IK chain to its tip (a mast's sections stacked: a topmast on its
  lower mast); for each pivot a bone at its pivot by what it is — a wheel at its middle about its thinnest way,
  a turret at its ring about y (±π), a gun at its trunnions a quarter from the breech (the end nearer the
  middle) elevating about the level line across it (−0.15..0.35), a rudder at its fore edge, a yard braced
  about y — on the part it stands on (a gun on its turret: its pivot in the turret's box, or its box overlapping
  a bigger one); for what flutters a bone where it hangs from the tip of what bends (each frond from the trunk's
  top); cloth pinned to the bone nearest its head; a line's two ends tied to the nearest bones; a garment
  skinned, gear held. Each bone is driven by the item's pose (`pose.<bone>`: rig/rigFiles.js `jointsPose`).
  On a ship (masts among the parts) `standingRigging` adds two shrouds and a stay a mast as lines. **Save rig
  file** writes it in the Rig's format (GR: `fireSim.rigEvents` v1, `rigFileOfObject`: its skeleton, its
  joints as the drivers read them, its parts' rig, animations by what it has — sway, wheels, traverse,
  elevate, steer, brace, cloth, drop), keeps it in this browser (🎬 Rig events opens it, its Skeleton & IK edits
  it; `rigsOfObject` finds kept files too) and downloads `<name>.rig.json`. **Make group** puts a group of three
  of it in 👥 Groups (`groupOfRig`: the new kind **Rigged objects**, its members `{ object, rig: 'file#rig',
  count }`, each placed in its formation's slot as an `imported` object: ai/groups.js `groupVehicles`). The
  example: public/examples/rigs/palm-tree.rig.json (the palm's: 11 bones) and the **Palm grove** group.
- **The motion map and a mapped object in the Rig** (FEAT-165, FEAT-169; objects/motionMap.js, objects/mappedSkin.js,
  render/riggedObject.js `buildMappedFigure`, rig/mappedPanel.js). Physics › **Motion map**: its model (rigid, plant,
  four-legged, a person, a creature, soft, cloth), **✨ Auto-suggest** (its parts mapped by their names, a plant's by
  its rules — green is leaves, its top band leaves — and its rig file's parts by their use: bends a trunk or a mast,
  flutters leaves, hangs fruit, a pivot by its name, cloth a sail, a line), its parts listed with their forces, and
  **🦴 Open in the Rig**. **Save rig file** (above) reads the rig into the map too (`motionFromRig`: `motion.rigFile`
  = 'file#rig', its parts mapped), so the object is mapped as soon as its rig is saved. Each part's forces are its
  phys: its wind response (none, bends, flutters), stiffness (its natural frequency, 0.35–2.75 Hz, and how far it
  gives), damping and mass (kg, else its role's: a trunk 120, a frond 2); `stepSway` runs each part as a damped
  spring pushed by the wind's drag (its bend ∝ (v / 25 m/s)², gusts on top), a fluttering part fluttering over it.
  In the Rig an object with a map that no fitted rig plays — a plant, soft, cloth, a person's map, or one a rig file
  names (`mappedInRig`; not a building) — is listed under *Rigged objects* as "mapped: plant…" beside the octopus
  and the pivots. Its figure: its rig file's skeleton (the palm's 11 bones), else one made from its shape (a trunk
  of four bones and a crown; a top bone), its own mesh skinned to it (a merged plant separated by its shape again,
  as the rig was prepared: its trunk's vertices on the trunk chain blended across each joint, each frond on its
  bone; the palm's 136 796 vertices in about 0.2 s in node; anything else by its nearest bone segment). Its clips:
  still air, **In the Rig's weather** (the 🌧 Weather tab's wind and direction: `rigWeather`), a breeze (5 m/s), a
  strong wind (12), a gale (24, gusting), a hit (a push, then back). Its section: the Rig's wind and its direction,
  and each part's response, stiffness, damping and mass, changed live and kept on its entry's map a moment later.
  Its bones in 🦴 Bones, its trunk's IK chain dragged in 🦴 Keys.
- **Edit** (objects/meshEdit.js, the operations as plain data): vertices, edges, faces (1 / 2 / 3),
  picked by a click (Shift adds), a box, a loop (Alt+click, a double click); the gizmo (G / R / S,
  X / Y / Z) on what is picked, live, one undo step on release; extrude (E), inset (I), bevel (B: a
  face's), loop cut (Ctrl+R: on the plane through what is picked, square to an axis), merge (M), delete
  (X), fill holes (F), mirror (both halves or not); the whole object moved, turned, scaled; its origin;
  seams marked for the smart unwrap. **PLAN3 GE**: **Bevel edges** (Ctrl+B: the sharp edges, turning 30° or
  more, among the faces picked, or all, chamfered the distance each side: each face cut d from the edge, then
  every vertex near an edge clamped to its chamfer's plane, a few passes, so three edges meeting make a small
  corner; closed, a box's twelve edges take 12 d²/2 of its volume: `bevelEdges`); the **loop cut slid by the
  mouse** (Ctrl+R or *Slide a loop cut*: its plane follows the mouse along the axis, X / Y / Z another, a click
  cuts, Esc stops: stageTools `startCut`); the **knife** (K: two clicks on the object; the faces seen between
  them cut along the line as the camera sees it, the T-junctions closed: `knifeCut`); **Bridge** (two open rims
  joined by a band of faces: `bridgeLoops`); the **edge loop goes on across a sharp corner** (square to the
  crease, round a box: `edgeLoop` `across`). Each a new mesh through `MeshSculpt.replace`: one step of the undo;
  uv, colours and regions carried. A section with no mesh says why and offers *Import its files
  again…* and *Start from a box* (it stopped the panes after an import that could not be read).
  **Subdivide all**; **Sharp edges** (the crease angle, above); its height.
- **Sculpt**: the body's brushes (push, pull, smooth, inflate, pinch, flatten, crease, grab: one
  move for both, sim/bodySculpt.js `brushMove`), their falloffs, radius and strength, symmetry across
  x, a mask (painted, inverted, cleared), undo / redo by stroke; where a stroke stretched its faces,
  their long edges are split (objects/design.js `splitLongEdges`, on by default): the mesh gains faces
  where it is worked (objects/sculptMesh.js `MeshSculpt`); and before a dab the faces under it are made
  fine enough for the brush (`refineUnder`: edges longer than a quarter of the radius split, not below a
  quarter of the mesh's own edge; not while a mask is painted): on a coarse mesh (a box of a few faces a
  side, a low-poly import) a dab moved the few vertices it covered and the dent came out faceted, its
  faces folded over. **Layers** (objects/objectLayers.js), as the
  body's sculpt has them: **+ Layers** makes the surface so far the base; up to 8 named layers, each a
  strength (0 off, 1 as sculpted, 2); a stroke goes into the ★ layer (or the base itself); **+ Layer**,
  ✕ remove, rename, **Fold into the base**; every step undoable. The same mechanism as the body's
  (sim/bodySculpt.js): each layer a sparse lattice of offsets (its `Field`, kept by `encodeField`, its
  layers and their undo by `SculptDoc`) over the object's frame fitted into the body's lattice (a cell
  about half the mean edge); a vertex reads the layers where its base is (trilinear), a brush's change
  spread over the cells round its base (as far as the faces are apart). So split faces and subdivision
  keep the layers. Kept as the entry's `design.layers` and the base as a `_BASE` attribute in the
  `.glb`; booleans, a new start, Subdivide all and a new height fold them into the base (undo brings
  them back).
- **Materials**: its regions, each a name, a colour, a **look** and a sim material (wood, steel, glass,
  …: what burns, breaks, conducts); **+ Region**, **🖌 Paint** the ★ region on with the brush, **Fill all**.
  A region is a part of the object in the world (its voxels of that material). The **material
  browser** (objects/looks.js): the built-in looks (render/materials.js kinds, render/pbr.js patterns),
  the material library's, one plain look per sim material, each a ball drawn once by the world's
  renderer (where the patterns' textures are baked) into a small render target and kept; a search and
  headings; hover shows it on the object (the ★ region or the whole), a click gives it to the ★ region,
  a drag onto a region's row or onto the object to that region (one undo step). A region keeps its look
  (`region.look`; `part.look` in the entry) apart from its sim material; a look picks the sim material
  it goes with (`simForLook`). Drawn in the stage with its pattern too (PLAN3 GE: the stage is another
  WebGL context than the world's, where the patterns are baked; the layers it uses are read back from the
  world's renderer as plain bytes, render/pbr.js `pbrLayerPixels`, into the stage's own texture arrays,
  `pbrContext`, and its materials draw with those: `material(name, { context })`; bricks were black there)
  and in the world (render/importedModels.js `withLooks`).
- **Material layers** (PLAN3 GE; objects/materialLayers.js, objects/layerPanel.js, objects/layerTextures.js):
  the ★ region's look as a **stack**: its base (the look, its pattern, or its own base colour map) and up to 8
  layers over it, each **paint, rust, dirt, moss, dust, a decal or your own** (a preset each: rust at the
  edges, dirt in the cavities, moss and dust on what faces up), with its colours (a second for its grain),
  roughness, metal, relief (mm: paint stands proud, so a chip shows its edge; rust and moss bumpy), grain,
  a **blend** (normal, multiply, overlay, screen, add) and an **opacity**; ☑ on, ▲ ▼, ✕, a thumbnail each.
  Its **mask**: procedural (all over; **edge wear**: near the sharp convex edges and where the surface curves
  out, its width; **cavities**: the concave edges and hollows; **height** (a band of its height); **facing
  up** (a band of the normal's y); **noise**; a **decal** projected: a disc, square, ring, stripes or an
  image, placed by a click on the object) with its amount, breakup (noise on its edge: chips, not a band),
  softness, noise size, inverted, another noise; and **painted** with the brush on the object (🖌 paints,
  ⌫ erases, Ctrl swaps them; the radius, the strength, symmetry): the dabs are kept as points of the
  object (`[x, y, z, radius, strength]`), so they outlive a stroke that splits faces, a boolean, an
  unwrap. The stack is **baked into the region's maps** in its uv (base colour, normal from the height,
  roughness + metalness packed as glTF has them) in a worker (`bakeRegion`; the object unwrapped first if
  it has no uv): a quick bake (256) shows at once while a slider moves or the brush paints, the full one
  (the quality's texture size: 512 at medium, 1024 at high, 2048 at ultra) a moment later; every change
  one step of the undo. The bake is what the stage draws, what the world draws (the `.glb`'s material
  textures) and what GLB and OBJ export (the OBJ's `.mtl` names the base colour, normal and two grey
  roughness and metalness images); the stack is kept with the region (`region.layers`: the entry's
  part, the `.glb`'s extras, the `.object.json`). The region's **sim material stays as it was**: a layer
  changes what it shows, not what burns.
- **Textures & UV** (objects/texturePanel.js, objects/uv.js): the ★ region's slots, base colour
  (`region.map`), normal, roughness, metalness, occlusion, emissive (`region.maps`), each from an image
  or kept from an imported glTF / OBJ / FBX (textures.js `regionSlotMaps`), with its tint, tiling and
  offset (`region.tex`), and a slot's **own tiling** over the region's (`region.tex.slots`, PLAN3 GE: a
  detail normal map tiled finer than the base colour); a separate roughness and metalness map **packed into
  one glTF image** when written (green and blue: `layerTextures.packedRoughMetal`; the separate ones kept in
  the extras to edit); written into the `.glb` (embedded; `extras.regionMaps`, `extras.tex`) and named
  in the OBJ's `.mtl` (`norm`, `map_Pr`, `map_Pm`, `map_Ke`, `map_ao`). **Unwrap**: smart (charts by
  angle and marked seams, laid flat, packed in 0..1), box, planar, cylinder, sphere; vertices split
  where the uv parts (twins at one place). The uv editor: the islands over the base colour, picked,
  dragged, scaled, turned, flipped (each one undo step). No library: written here.
- **Physics**: name, tags, heading; collision (a box, its hull, voxels and their size), weight; its
  shape in cells.
- **Import/Export**: **3D files** (glTF / GLB with its .bin and textures, OBJ with its .mtl, FBX, STL,
  PLY: models/meshTools.js with three.js's loaders; photogrammetry meshes from Meshroom,
  RealityCapture or Polycam come in this way, textured); a **point cloud** (PLY of points, XYZ / TXT /
  PTS / CSV, LAS 1.0–1.4 uncompressed; LAZ is refused) meshed in a worker
  (objects/pointCloud.worker.js, objects/scan.js) with its progress: at most 2 M points (every k-th),
  thinned to one a half cell, normals from neighbours turned to agree (Hoppe), a signed distance on a
  grid of *Detail* cells (32–192) along its longest side, marching cubes, specks under 2 % dropped,
  decimated past 120 000 faces, coloured from the nearest points; **a photo** (objects/photo.js,
  nothing uploaded): a **relief panel** or a **closed relief slab** from its depth, by **Depth Anything
  V2 Small** (Apache-2.0) run in the browser by **transformers.js 3.0.2** (Apache-2.0), both fetched
  from jsDelivr / Hugging Face on first use, pinned (the model at commit
  `4472b7362082ad9968fee890ca0f1e5aca36b93d`), cached by the browser; where it cannot load, a
  **luminance relief** (bright = near) and the status says why; or its **silhouette** (the background
  the border's colour or a click on the photo's preview, a tolerance; the biggest piece, its holes
  filled; marching squares, simplified) **extruded** to a thickness or **lathed** round its upright
  axis (each row's half width its radius, smoothed down the rows so the mask's whole-pixel steps make no
  ridges; the photo wrapped so each side shows it as seen from the front, read inside the subject: each
  row's own middle, a pixel and a half in from its edge, over the photo with the subject's colours bled
  past its edge, `bleedSubject`, so neither the seam nor the texture's filtering takes the background in). **Export** the object as **GLB**, **OBJ** (+ .mtl, its photo, its regions' maps) or **STL**
  (its normals split at the crease angle in GLB and OBJ; STL's are flat by nature), as downloads; an
  imported one's original files; the whole library as JSON and back. (Why JSON at all: a single object already
  goes out as a standard GLB / OBJ / STL any tool loads; the JSON is only the library bundle, every object and
  its entry in one file.)
- **⤓ Export rigged .glb (with its moves)** (a rigged object only: objects/riggedGlb.js `writeRiggedGlb`, written
  by objects/glb.js `writeGlb`'s `skin` and `animations`): one standard **glTF 2.0 binary** that Blender and any
  glTF reader load skinned and moving (the Khronos glTF validator: no errors, no warnings). Its mesh with its
  materials and textures as the plain GLB writes them, turned into its bones' frame (the rig's yaw and scale: its
  head along +z, glTF's front), **skinned**: `JOINTS_0` / `WEIGHTS_0` (objects/rigFit.js `rigWeights`, as
  render/fittedBeast.js skins it in the world; four a vertex, summing to 1), the skin with its inverse bind
  matrices, its **joints named by bone** (`RIG_BONES`: body, hips, chest, neck … LF0–LF3 …, tail0–3) under a
  **root** joint (its lift and its roll). Its **moves as glTF animations**: each built-in move (stand, walk, trot,
  canter, gallop as `run`, graze, alert, lie, jump, rear, dead: render/beasts.js `poseBeast` as the Rig plays it on
  the spot, rig/standIn.js `animalPoser`) **baked at 30 fps** (rig/beastClips.js `bakeClip`: a gait over one stride,
  an act over its own time), a move **saved by keys** for it in the Rig (🦴 Keys, `clipsFor('entry:' + id)`) in its
  built-in's place and any new one after them; a rotation channel for each bone that turns, a translation for its
  body and its root (`clipAnimation`), linear, each animation's `extras.fireSim` { id, label, loop, keyed }. **The
  engine's own in extras**: each material's sim material, its part's physics and wind (`phys`, `wind`), and the
  scene's `extras.fireSim` (`format: 'fireSim.riggedObject'`): its name, tags, kind, weight, wind, collision, the rig
  in the file's frame and where it came from (forward, yaw, scale), its parts, its keyed clips, its moves, fps.
  **Imported again** (⤒ 3D files…, editor/modelStore.js `importFiles` → `riggedImport`): its rig (as the file's
  frame: no turn, no scale; its transform kept as the file is, pivot at the origin), its parts' materials,
  physics and wind, its kind and wind, and its keyed moves saved for the new entry; its skinned mesh read as a
  plain one in its rest pose (models/meshTools.js `unskin`: the world skins it again from its rig). The Rig's
  stand-in for a rigged object has the same button (beside 🦴 Keys; `exportRiggedEntry`, read from the store).
- **Place**: into the scene where Edit world's view looks.

**Rigs other than four legs** (objects/rigFit.js; Physics › How it moves). Besides *🐪 Rig as a four-legged
animal* (docs/engine/local-3d-generation.md), an entry's `rig` may be:

- **`kind: 'octopus'`** (*🐙 Rig as an octopus*, `fitOctopus`, found from the vertices of a mesh lying with its
  arms spread round it): `body` (at the ground under the head), `head`, `mantle`, `mantle1` (its tip), and each
  of its 8 arms a chain of 6 bones (`arm<i>_<k>`) to its `tips[i]`. Forward is where the mantle leans away from;
  the arms are the low vertices beyond the head's radius, split by their angle round it and followed outwards
  band by band, then ordered round it from the front (`armLabel`: *Arm 1 (front left)* …). Its skin weights
  (`rigWeights`): each vertex to its nearest bone and the next one on the same chain (never two arms).
  *Fit again* finds them again.
- **`kind: 'pivots'`** (written by code; the frigates'): its moving parts on hinges. `body` and `pivots`, each
  `{ name, label, role, parent, at, axis, min, max, parts }`: `role` one of `rudder, wheel, capstan, yard, gaff,
  gun, hinge, boat, other`; `parts` the regions it carries, whose vertices go wholly to it (the nearest pivot
  listing the part: a gun's barrel to its own trunnions); every other part is the body's.

`describeRig` says what a rig is; `RIG_CLIPS` its moves (an octopus: stand, idle, swim, grab, strike; pivots:
stand, steer, brace, guns, capstan, all). Placed in a world they stay still objects (their parts and phys roles
as any object's); their moves play in the Rig (below and in the Rig's section).

**The movie's kraken and frigates as examples** (File › Open… › Examples › *From the intro movie (rigged)*;
objects/examples.js `build()`):

- **Kraken** (its file is the source, FEAT-200: public/library/objects/creatures/fantasy/kraken/, no longer made by code; the
  game draws its body and eyes from it, render/kraken.js, with its rig file public/examples/rigs/kraken.rig.json):
  the film's body and eyes at the film's own detail (its body 72 × 48), its mantle leaning back, eight tapered arms
  lying out round it with their tips curled; regions Head, Mantle, Underside, Eyes, Arms, Arm undersides (suckers),
  all of skin; about 12 600 triangles (its levels 4 851 and 1 395), 123 × 29 × 123 m. Rigged by `fitOctopus` from
  its own vertices when it was made; edited as any object (📦 Objects, the Rig). `node scripts/codeObjects.mjs
  --check` checks its files (objects/fileCheck.js `checkObjectFiles`: they read, its levels are there, its pieces
  and pivots are its own, the index lists it; and the rig file that names it finds its body and eyes in it, its
  frame is a matrix, its weight is the rig file's).
- **Frigate** and **Pirate frigate** (objects/shipObject.js `shipMesh({ nation })`): the frigate's hull lofted
  from ship/frigateLayout.js (render/frigateHull.js `hullPoint`; copper, the wales, the ochre strake, oak),
  decks, masts, tops and yards (oak, pine), the sails as the film sets them (`sailGrid`, cotton canvas: thin
  closed slabs, so the voxels have no walls between them), staysails, spanker, the ensign in its nation's colours,
  36 iron guns on carriages, rudder and tiller, the double wheel, the capstan, the launch; about 8 300 triangles.
  Her rig of 43 pivots: each gun on its trunnions (elevation), the rudder (on its raked post), the wheel, the
  capstan, the yards of each mast with their sails (bracing), the gaff with the spanker and the ensign.

Their meshes are built by objects/meshBuild.js (`MeshBuild`: triangles and three.js geometries into
regions, welded; `centreOnBase`). Tests: test/riggedObjects.test.js.

**Used everywhere:**

- **Edit world**: *+ Add › From 📦 Objects* (or *Place*, or *+ Place* in the picker) puts it in the
  scene as an `imported` object of its library id (models/imported.js `importedParams`): its name and,
  when its shape's cells are small (under 48 000 characters), a **copy of what builds it** (shape,
  parts, collision, weight: `params.def`). Its properties have **📦 Open in Objects**.
- **Saved scenes** keep the id, the name and the copy: opened where the library does not have it, the
  copy stands in (its voxels shown, no mesh: render/statue.js), the outliner says "(its copy)"; without
  a copy, the magenta and black **missing-object cube**, the outliner and properties naming it
  ("Missing: Strongbox").
- **The Rig**: *Gear & loadout › Props from 📦 Objects*: what the selected man carries and the
  library's objects (their heading, size, materials; a click opens one in the module, **✋ Carry** gives
  it to him). Each carried object (up to 4; objects/carryProps.js) has its socket (**right hand, left
  hand, on the back, on the belt**: the hand bone, the chest, the hips, as the kit hangs), its **grip**
  (**one hand**; **two hands**: held before his chest, each hand on its side along its own x; **over
  the shoulder**: on the chest at the right shoulder, the right hand on its front end), an offset (m), a
  turn (°) and a size. Drawn on him from its library mesh (objects/carry.js `carryOn`; on the chest it
  follows his bent back with the kit, operator/kitFollow.js), the grip laid over the clip each frame
  after the pose (`carryPose`, a two-bone reach of the arm; operator/rig.js calls it after the kit). In
  two hands or over the shoulder his long gun is slung on his back first (`slingWeapon`: the weapon bone
  where the rifle rides when the carbine is in his hands): it stayed where the clip held it and a log
  went through it.
  Saved with the agent (ai/agents.js `props`, a human's), handed to his man in a squad (models/squad.js,
  the scene's man `props`) and carried in the world by his full figure (render/enemies.js).
  **Worn, not carried** (FEAT-198, PLAN3 GU): drag an object from this list onto a man on the stage (or **🧥 Wear**):
  a small chooser asks at which **attach point** (the one nearest where it was dropped, else the point its
  `worn:<point>` tag names: kit/headgear/glasses `worn:eyes`, kit/jewellery/watch `worn:wristL`), **🧥 Wear** puts it in his
  kit's worn objects (`kit.gear.worn`: object, point, offset, turn, size; up to 8), on him at once and saved with
  the agent. The Agent tab's Kit › **Worn objects** lists them (the point changed, ✕ off) and adds any library object
  at a point; its Head and face › **Face** has *Auto* (his own: the soldier's sunglasses), *None (bare-faced)*,
  clear, sun and reading glasses.
  **A figure's piece as a garment** (FEAT-204, PLAN3 HD): the **👕** of a piece (Pieces) saves it as its own object
  tagged as a garment (its kind by its name or place: a hat headwear, a jacket a top, boots footwear; the panel's
  👕 Garment row changes the kind and the fit), with its levels of detail; dropped on a man in the Rig the chooser
  says **👕 Wear**, and he wears it fitted to his body (people-and-ai.md, *Garments of other figures*).
- **The Story**: a choice's condition **An object (📦 Objects) or an item**: `{ object: 'Strongbox',
  state: 'present' | 'burning' | 'destroyed' | 'removed' | 'picked up' }` (story/story.js `objectState`,
  fed by story/runner.js: the placed objects of that name, their voxels, those alight, destroyed when
  under half are left, removed when taken out of the world (`removed`), and the world's pickups (a key,
  an extinguisher, a hose reel) by their id, type, key or label: there, or picked up once taken). Its
  actions (story/objectActions.js; on a choice in the Story page: *Then put an object there*, *…at x,
  y, z* (or *player*), *…turned*, *…its tag*, *Then take objects out*): `{ spawnObject: id or name, at:
  [x, y, z] | [x, z] | 'player', rot, tag }` builds it in the running world as Edit world places it (y
  above the ground, none: on what is there; numbered after the scene's own objects, so the condition
  sees it; render/props.js draws props that come later), `{ removeObject: id, name or tag }` clears the
  voxels of every such object and hides its mesh; the events `objectSpawned`, `objectRemoved` (and
  `objectMissing`).
- `?mode=objects` opens the module (on the object kept). A module's stage is mounted once however many
  ask for it while it loads (editor.js `stage`): a mode switched to while a picker loaded the Objects
  mounted it twice, two panels one over the other (an old region showing through, the face count of
  the other object, a canvas never sized and so drawn blurred). The view draws at the screen's pixel
  ratio (up to 2) and is resized with its box (a ResizeObserver).

The boolean's ghost is **sized on one axis** too (PLAN3 GE): S then X, Y or Z scales that axis only (the
tool's `scale`, *Even* puts it back).

Tests (PLAN3 GE): test/materialLayers.test.js (the stack cleaned, its presets through JSON, dabs merged;
the masks: edge wear at a box's edges and not its faces' middles, cavities in a notch's inner corner,
height, facing up, painted and erased; the bake: rust over paint with edge wear and a painted patch, the
steel under paint worn through, a flat face's normal; PNG written and inflated back; the baked maps in the
.glb's material, the stack in its extras, the .mtl's names, through save, load and the .object.json),
test/objectsEditMore.test.js (edge bevels closed with the volume they take, only the faces picked; the knife;
a bridge; the edge loop round a box; a slot's own tiling and the packed roughness + metalness through the
.glb; the ghost sized on one axis), test/assistantObjects.test.js (the assistant's Objects tools: below).

Tests: test/objects.test.js (the primitives closed; the library's new / read back / duplicate / rename
/ delete and the picker's headings and search; sculpting a sphere with every brush, symmetry, the mask,
split faces, undo and redo, painting a region; boolean subtract, add and intersect by volume; a big
mesh's boolean the same with and without the box prefilter and quicker with it, its progress, the
regions' maps kept; GLB out and back in with the same vertices, OBJ and STL; a box's faces flat after
export and import (GLB, OBJ), a sphere not split, a cut's rim split, welded back; sculpt layers (a
layer's strength 0, 1, 2; a second layer; undo and redo of strokes, layers and a strength drag; the
base sculpted; kept and read back; folded); a sphere's point cloud meshed closed at the right
radius, decimated; a vase's silhouette lathed to its radius at each height, extruded; the depth
fallback's heightfield, a closed slab; placing in a scene, its copy without the library, the missing
sign, the Story's object condition), test/objectsImport.test.js (STL, PLY with colours and FBX from
test/fixtures, made by test/fixtures/makeObjectFixtures.mjs; a PLY of points refused as a model; point
clouds from PLY, XYZ and LAS, LAZ refused, meshed closed; a textured .glb imported, made sculptable:
its uv and its region's map kept through sculpting, saving and the OBJ's .mtl), test/objectsPanel.test.js (with
test/fakeDom.js: the module after Groups, its sections, the lifecycle Objects → Rig → Groups → Story →
Scene → Objects bringing its panels and overlays back; a boolean applied and undone, a new start,
autosaved; a region added and filled; weight; the exports; Place; + New object…; layers started, added,
kept and folded; the crease angle kept; the layout rule at 1280×720 and 1920×1080), test/topBar.test.js
(the five modules), test/kitFollow.test.js (an object carried: on the hand, back, belt; two hands and
over the shoulder with the hands on it; saved with the agent and carried by his man in a squad),
test/story.test.js (an object spawned where said, seen by the condition, removed by its tag),
test/riggedGlb.test.js (a rigged object's .glb: its joints by bone, their inverse binds at their rest, weights
summing to 1, its head along +z, the materials' sim materials, physics and wind, every built-in move and the keyed
ones with their lengths at 30 fps, unit quaternions, the extras; read by three.js's GLTFLoader: a SkinnedMesh on its
skeleton, the walk's hooves, head and tail where the engine's figure has them, a vertex at rest unmoved; imported
into another store: its rig, transform, parts, kind, wind and keyed moves as they were, exported again the same;
a still object refused; the human figure's .glb: his 22 bones, his clips sampled, one he cannot play left out, his
place and clip on the stage kept, his foot stepping in the walk), test/riggedGlbPanel.test.js (the button for a
rigged object only, the .glb downloaded).

## Models from real 3D files (the model library)

Edit world › **+ Add › 📦 Model library (3D files)…** opens the model library over the view (its objects are
made, sculpted, scanned and exported in the [📦 Objects module](#objects-the--objects-module); **📦 Objects…** and a card's **📦** open it there)
(editor/modelLibraryUi.js): a grid of pictures of your imported models and of the project's own
(every model in models/index.js, drawn as its voxels the first time it is shown and kept). Search by
name, tag or a part's material; filter by source (imported, project models). **Place** puts one in
the world: click where it goes, as with the palette. An imported model is a scene object of type
`imported`, its params the library id (and a scale).

**Import**: drop files on the library, or **⤒ Import 3D files…**: a `.glb`; a `.gltf` with its
`.bin` and textures; an `.obj` with its `.mtl` (and textures); an `.fbx`, `.stl` or `.ply` (a PLY of points only is a point cloud: 📦 Objects meshes it), picked or dropped together. They are
read with three.js's loaders (models/meshTools.js `parseModel`: the files the model names are found
among those given) and the original files kept in the browser's IndexedDB (editor/modelStore.js;
localStorage is too small for them). A picture is rendered at once with an offscreen renderer
(128 px) and kept with the entry. A model taller than 30 m is taken to be in centimetres.

The **object editor** opens on a new import (and from the library's **Edit**, or a placed model's
**✎ Edit the model**):

- a 3D preview to orbit, on a grid of 10 cm (1 m under a big model), its size, triangles and cells;
- **scale**, or its **real height** in metres (the scale follows); the file's **up axis** (y, z, x
  or their negatives: many programs make models z up) and **quarter turns** about x, y and z; its
  **pivot**: its base's centre, or where the file has its origin;
- **collision**: what holds it in the world, shown over the model (the model see-through): a **box**
  (its mesh drawn over it), its **convex hull**, or **voxelised** from the mesh at a voxel size you
  choose (at most 64 cells along its longest side): its surface and what it closes in, each cell
  the part it came from;
- each **part** (a mesh, or a material of one) and its sim **material** (wood, oak, pine, plastic,
  rubber, upholstery, fabric, cotton, polyester, paper, wax, steel, aluminium, copper, brass, glass,
  ceramic, stone, sandstone, concrete, brick, plaster): what burns, chars, melts, shatters or
  conducts. They are guessed from the parts' and their materials' names (glass, steel, chrome,
  wood, oak, cushion, tyre…; a file's oak or pine is cut wood, the sim's oak and pine are living
  trees), then a metallic finish (steel), a see-through one (glass), then the colour (brown: wood;
  near black: rubber; grey: stone; bright: plastic). Pointing at a part's row lights it up;
- its **weight** (kg, optional: else its parts are solid of their materials), its **name** and
  **tags**. **Save to library**, or **Save and place in the world**.

**In the world** (models/imported.js) the object is hidden voxels of its parts' materials over its
shape, its mesh drawn over them by render/statue.js as a scanned object is (models/scannedProp.js):
it burns, chars, glows, melts, breaks and flies apart with its voxels, piece by piece. Voxelised,
each part keeps its own material (a stool's wooden seat burns, its steel leg does not); a part
thinner than the world's voxels still fills the voxel it is in. A box or a hull is of the material
most of it is. A weight spreads over its voxels as their density. **Burning at start** lights it at
its lowest cell of a part that burns. The library's entries are made known to the world when the
page opens (models/modelLibrary.js `registerEntries`); a scene with imported objects is built again
when they come in, or when one changes in the object editor. Metals are drawn at most half metallic
(the world has no environment for a mirror finish to reflect: it would draw black).

**Saved with the scene** by library id only. Opened where that model is not in the library (another
browser, an entry deleted), a **missing-model cube** stands in its place, magenta and black, the
outliner and its properties saying so; import the model or the library file and it is back.

**Export library** writes the whole library as one JSON file (`fireSim.modelLibrary`, version 1):
the entries with their original files inside as base64; **Import library…** reads one back (an
entry of the same id is replaced). The library's **Online sources** area is empty: Poly Haven and
Sketchfab need an account or an API key to browse and download from, and a source can be added there
once one is given; until then, download a model there and drop its files in.

An entry (models/modelLibrary.js): id, name, tags, source, its files' names and the one read, its
transform (scale or height, up, quarter turns, pivot), collision (mode, cell), parts (name, colour,
material), weight, picture, and its **shape**, made from the mesh in its own frame (y up, metres,
the pivot at the origin): its bounds, the cells (each a part's number + 1, run-length coded, base64)
and the convex hull as planes. models/imported.js builds the object from that shape without the
mesh, so scenes with imported models build in node too (test/modelImport.test.js reads the fixtures
in test/fixtures: `chair.glb`, `post.obj` and `post.mtl`, made by test/fixtures/makeModelFixtures.mjs).

## Story (the storylines)

**📖 Story**, the fourth mode beside Play, Edit world and the Rig, draws the storylines as a graph
(story/storyPage.js): the start, scenes (a scenario and a place in it), moments, talks, movies
([Movies in a story](#movies-in-a-story)), endings, and between
them the player's **choices**, each with its condition: an event of the world (an agent killed, found
by a dog, a crash, a door opened, the phoenix freed, a place reached…), so many times, of someone
(name or unit); a place reached; a time in the node; a flag or a counter; or all / any / not of these
(JSON). The city's events can be waited on too (a riot started or dispersed, the police line
formed, an arrest, you among the arrested, a burglary, the police called, a shop smashed or
looted, tear gas). **Characters and objects**: a choice can test a character of the world by his
name, label or unit (`{ agent: 'Gate guard', state: 'dead' | 'down' | 'asleep' | 'alive' | 'alerted' | 'fled' | 'joined' }`,
  read from the world now: story.js `agentState`; the statuses are defined once in `story/agentStatus.js`
  (`dead`, `down` (wounded, knocked out, thrown, crawling), `asleep` (a man, a dog or an animal), `alerted`,
  `fled`, `joined`, `alive`) and read there by the face rig (`operator/faceAnim.js`: a sleeper's shut lids,
  a down man's pain) and the plain figure (`render/enemies.js`: lying asleep, the sleep and down mood lights)), or that you have talked to him
(`{ met: 'Gate guard' }`: a talk with him ended, by his name or unit, kept on the run and its path as
`run.met`); `{ object: 'Crate', state: 'present' | 'burning' | 'destroyed' | 'removed' | 'picked up' }`
tests an object of the 📦 Objects library or an item (a key, an extinguisher, a hose reel: by its id,
type, key or label, part of it too), `{ group }` a group of the 👥 Groups library. The side panel has a field
for each (*When*: *A character*, *Talked to a character*). A choice sets flags and counters, and loads the next scene (and its place),
shows a message, or starts a riot in the city (`riot: { size }`: main.js starts it once the city
is there), or sets a character's attitude (*Then set a character's attitude*: `agent` and `attitude`, `join`,
`pass`, `alarm` or `attack`, on each living character it names, as a reply's attitude does:
dialogue.js `applyAttitude`, its world events news like the dialogue's), or puts an object of the
📦 Objects library there or takes one out (`spawnObject`, `removeObject`), or has the view ride with what is in the air (*Then follow*: `followCam: { target }`, your
next shot by the bullet cam, the nearest thing in the air, a grenade, a rocket, an arrow, a drone:
cinema/followCam.js, PLAN3 CV), or sends you or an agent to train at a place (*Then train*: the place,
who, where, within how far, the disciplines, the nodes he came for, the master: `train: { … }`, ai/training.js
`trainForm` / `trainOfForm`, a name or label not known left out and said so; PLAN3 DG, DI). `?mode=story` opens this mode. Drag the nodes; ✚ Connect and click two nodes for a choice; the bar counts the storylines
from the start to the endings. **▶ Run** (in the bar's second row; the storyline is the one picked in **📖 Story ▾**) plays it from its start: the world's events go through
it each frame (story/runner.js), the path taken lights up in the graph, and an ending keeps the
playthrough. The stories are kept in the browser; ⤓ Export / ⤒ Import as JSON.

### Movies in a story

A **movie** node (**+ Movie here** in the board's menu; story/story.js `kind: 'movie'`) plays a movie
at that point of the story: a film of the game (`film`: story.js `MOVIES`, the scenes that are films:
`intro` the [intro movie](#the-intro-movie-srcintro), `officeMovie`, `spellHall`), or a sequence of the
🎬 Movie of the place you are in (`sequence`: its name in the Movie panel, saved with the scene;
cinema/director.js `playMovie`). Its side panel picks the movie and whether it **can be skipped**
(`skip: false`: no skip button, Esc does nothing). In Play the story **waits** there: the runner
(story/runner.js `playMovie`) hands it to main.js (`playStoryMovie`: a film's scene opened if it is not
the one shown, then played by the intro's player; at its end you walk where the film leaves you) on
the first frame it can (in Play, nothing loading, no other film playing). Its edges wait till it
**ends or is skipped** (story.js `waiting`, `watched(run, how)`: `ended`, `skipped`, or `missing` when
it could not be played, and the story goes on); a choice *at once* then follows it, and a choice's
time in the node counts from the movie's end. The run's path keeps `{ movie, how }`, so a replay goes
through it; a movie node come to again plays again. Read back from a file or the browser's store a
movie node is made sound (`normalizeNodes`: one film or one sequence, `skip` only when false). The
assistant's story tools take it (`addScriptStep` / `updateScriptStep` fields `film`, `sequence`, `skip`;
`listScriptEvents`' words list the films; `getScriptState` shows the movie playing).

**Castaway on Wreck Point** (story/examples.js `wreckStory`, an example story,
public/examples/stories/castaway-on-wreck-point.story.json) is a story of the Fantasy world that
begins with the intro: Start → the movie *A passage on a frigate* (the intro, skippable) → *The beach
at Wreck Point* (the intro's scene, place `wreck`: the movie already leaves you there) → *Alone on the
sand* (8 s) → *Wreckage on the tideline* (15 s, the flag `salvaged`) → *Castaway* at nightfall (45 s),
or *Taken by the sea* if you wade out and are swept away.

Limits: not played through in the browser here (the runner, the hooks and the story are tested in
node: test/storyMovie.test.js); a sequence is the Movie of the place you are in when the node is
reached (none by that name: `missing`, the story goes on); a film other than the intro ends where its
own hand-over leaves you (the office raid's lab, the spell hall).

### Conversations with agents

A story keeps its **conversations** (story/dialogue.js): dialogue trees of lines (said by him, by
you or a narrator) and under each line the player's **replies**, each leading on to another line or
ending the conversation there. A reply can be shown only when its condition holds (a flag, a counter
such as gold ≥ 5, an item, a reply said before, a conversation ended (`talked`), that you talked to a
character (`met`), or all / any / not of these) and has effects: flags
and counters set in the story's run (for its choices to test), an item he gives (and the flag
has_<item>), a place he tells of (knows_<place>) and **his attitude**: *join* (his side becomes yours),
*pass* (neutral: he lets you by), *alarm* (he runs to look and the alarm sounds), *attack* (he takes
you for the enemy where you stand). A conversation goes with an agent whose name or unit contains
its `with` (`*` anyone), in a place if it names one.

In the graph, **+ Talk** adds a talk node: the conversation is open in Play while the story is there
(or anytime, if it says so). Its choices wait on `{ said: '<reply id>' }` (that reply chosen) or
`{ talked: '<conversation id>', ended: '<line id>' }` (it ended at that line; no line: however it
ended); `{ item }` tests a gift. Each reply makes a world event (`said`, and `talkEnded` at the end)
that the story takes as any other; its effects are kept in the playthrough, so a replay sets the
same flags. **💬 Conversations** opens the editor in an overlay (story/conversationEditor.js): the
conversations, their lines as an indented tree with the replies under each (where it leads, a new
line, reorder, delete, the condition and effects folded under it) and a **▶ Preview** played with
the flags and counters you give it, listing the events it makes.

In Play, walk up to him and press **E**: the dialogue box at the bottom of the screen
(story/dialogueBox.js) shows his line and your replies (click, **1–9**, or the gamepad as in the
game menu; **Esc** walks away). The world is all but held while you talk; he stops and faces you.
When it ends his attitude goes into his AI (ai/sides.js side, ai/enemies.js state). An empty library
starts with **The castle gate** (story/examples.js): the guard at the Fantasy castle's gate, talked
past (with the smith's errand), bribed with the story's gold, asked for another way in (the postern)
or fought; and **Riots in the streets** (`riotStory`): a riot in the city, joined, helped against,
a shop stood by, or slipped away from (*The city's police and riots* in
[people-and-ai.md](people-and-ai.md#the-citys-police-and-riots)); and **Castaway on Wreck Point**
(`wreckStory`), which begins with the intro movie ([Movies in a story](#movies-in-a-story)).

## Terrain (the ground from above)

**⛰ Terrain**, the fifth mode beside Play, Edit world, the Rig and Story (editor/terrainMode.js),
edits the world's ground seen from above. The scene's terrain is picked by itself (several: a list
at the top of the panel; none: **⛰ Take over this ground** or **+ New terrain**, flat, covering the
world, put first in the scene with what stood on the ground set on it; in a scene whose ground is built in code (objects lay its natural ground) only **Take over this ground** is offered, as a new flat terrain laid first would lie under the generator's ground and its brush strokes would not show). The camera looks straight
down over the whole terrain; the wheel zooms, the right button pans, **V** tilts it to look at it in
3D (the middle button, or Alt + drag, then turns it), **F** fits it again. `?mode=terrain` opens it.

**Take over this ground** (a scene whose ground is built in code: most of them, the intro's docks,
the city, the great forest, the office…): the scene's voxel ground is sampled into a terrain
(models/groundTakeover.js), a few rows of columns a frame with a progress line under the buttons,
then the terrain is put last in the scene (the other objects keep their numbers, so their random
details stay) and the scene is rebuilt from it; one undo step. The terrain holds the ground as a
**height map** (models/terrainHeightmap.js, its `params.heightmap`) at the voxel size: per voxel
column its top, how deep its column goes, its water, and what it is made of (a palette of the
generator's layers from the top down, how thick each is, their colours and colour variation,
read back from the voxels' tints, and the nearest terrain surface: grass, soil, sand, gravel,
paving, rock…). When the scene builds, the generator's ground is stripped first and the terrain
lays it again into the empty cells only (models/voxelizer.js buildScene): before any stroke the
world is the same voxel for voxel (the docks, the city, the great forest, the village, the castle,
the temple, the harbour: no voxel differs, the tints within one step of 255; see the differences
below). From then on the brushes, areas, roads and water edit the real
landscape; saving the scene (in the browser or as a scene file) keeps it, and loading it lays the
terrain's ground in place of the generator's. A built-in scenario stays as it is in code until it
is saved as a scene.

**A stroke rebuilds only what it touched** (models/terrainRebuild.js). A brush stroke, a road or an
undo/redo of one on a taken-over ground no longer rebuilds the whole scene (C.restart: every
generator, the simulation and every renderer, 50–85 s on the city and the great forest): the
terrain's field before and after (terrainField, a few ms) gives the cells whose column changed
(their top, surface, make, depth, water, moisture), and one cell round them (a column's depth reads
its neighbours'); in those voxel columns the terrain's own voxels are cleared and its prims laid
again (voxelizer.js `placeObject(…, { clip })`), into the empty cells as in a full build, so the box
comes out voxel for voxel as a whole rebuild lays it (test/terrainRebuild.test.js: a 3 m raise beside
a building in the city, equal to the full rebuild, then undone, in well under a second). The world's
lists are brought up to date and the renderers mesh again only the chunks whose voxels changed.
Undo and redo of a stroke go the same way (editor.js restore → terrainMode.js `quickRestore`: the
scene differs from this one only in the picked terrain's brush layer). In a scene of places (the Port
city's city) the layer is in the scene's JSON twice, its objects kept as the scene's and in their zone:
`quickRestore` takes the layer from every place the marker stands, where it used to compare round the
first alone, never matched, and so every undo and redo there loaded the scene whole (about 1.1 s, the
look reset, a redone stroke drawn as grey cubes). The scene is kept for undo in one pass of
`JSON.stringify` (editor.js `sceneText`), not three. Seen in a browser (2026-11-28, the city, a 1.5 m
raise beside a building): the stroke 0.34 s, undo 0.20 s, redo 0.19 s, all in the same world, the
redone bump textured. The building beside it looks grimy with dark windows before and after an undo
or a redo alike: its own look in that light, not something the rebuild did (it clears and lays only
the terrain's own voxels). Painted vegetation (it adds
objects), a turned terrain, a change of its size, or the vegetation its areas planted in the box
rebuild the scene as before. Left to the next full rebuild: the ground cover's tufts and mushrooms
over a raised spot keep their height; the snow field's depth from snowfields.

**Structures keep their top.** A raise on a taken-over ground rises in a column only up to the first
voxel not the terrain's above its top as taken over (models/terrain.js gives its prims a `cap`, the
voxelizer stops the column there): before, a raise beside a building laid the street's concrete in
its rooms (209 voxels for a dab beside each of the city's buildings) and over what stood on it.
A raised column is added to, not lifted (PLAN3 DI): it is laid down to its bottom as taken over; laid
from its new top as deep as it was, it came up whole and left a void under it, the ground gone from
under a house's floor (the docks' house on air) and the raised ground up against it.

Where the ground ends: per column, from its lowest solid voxel above the world's ground layer up,
the voxels of a ground material (soil, grass, sand, gravel, rock, basalt, ash, mud; paving:
concrete, a street's; not cut stone, sandstone or flagstones: masonry, a statue) laid by *the
land* (the world's ground layer, or an object whose natural ground is the lowest voxel in at least
64 columns and 1 % of them: fantasyLand, portLand, the island, the city's streets, the colossus's
rock; never a tree, a boulder, a camp's sand), then the land's water on it. The first voxel that
is not (a quay's masonry, a building's slab, a tree's trunk, a boat) is where the structures begin:
it and all above it stay as they are. The world's ground layer (y = 0) is never taken; its bare
columns are ground of height 0 (nothing to lay, but a brush raising there lays its material: the
scenes whose ground is only that layer, the surveillance post, the orchard, the crag). Sizes: the
docks 5 KB saved (5 kinds of ground), the city (300 × 300 m, 1 m voxels) 33 KB saved and 720 KB
in memory while it builds (7 kinds), the great forest (96 × 76 m, 0.5 m voxels) 43 KB and 230 KB
(4 kinds); sampling them takes 0.1–0.25 s in all, spread over frames. A rebuild costs the scene's
own plus the strip and the terrain (~0.1–0.3 s for the city and the great forest), as on any
terrain scene.

Differences, where a generator does more than a palette holds: the island, the camp island and the
dunes shade each column (or each voxel) a colour of its own, and the colossus's rock has a banded
skin at the waterline (barnacles, weed) voxel by voxel: those come back with up to 12 colours per
material (the island: 20 k voxels' tints off by more than a step, by up to ~20 %; its height map
186 KB, 502 kinds; the camp 240 KB); a column of more than four layers keeps three and the rest
as the fourth (the island: 69 voxels of the volcano's basalt under its soil). Left as they were:
what the generators placed by their own ground heights (trees, props with a fixed height) stays at
that height when the ground under it is lowered or raised.

The panel on the left holds the tools (**1**–**0**), grouped under **Brushes** (Areas, the ground
and paint brushes, Reef, Dunes, Lava stream, Snow field, Avalanche slope) and **Polyline** (Road,
River, Route, Railway). Top, Tilt 3D, Fit and Wind are in the top bar's **▦ View** menu while the
Terrain mode is on (V, F, W still work); the film and the movie timeline are not Terrain panes.

- **◩ Areas**: the terrain's areas as in Edit world (the list, + Hill / Pit-lake / Plateau / Patch /
  Polygon, the picked one's fields, its vegetation). In the view their outlines, and on the picked
  one its handles: drag the centre (or anywhere inside it) to move it, the blue side handles to size
  it, the green one beyond its edge to turn it, a polygon's corners; Shift + click on a polygon's
  edge adds a corner, Ctrl + click on a corner removes it; Del, Ctrl+D, Esc as in Edit world.
- **Brushes**: ▲ raise and ▼ lower (by the strength, in metres), ≈ smooth, ▬ flatten (at the height
  where the stroke begins, or at a height you give), ∿ noise (rough ground, ± the strength),
  🖌 paint a surface (grass, soil, mud, sand, gravel, paving, rock, volcanic, ash, snow, water, lava),
  🌲 plant (trees by kind or a mix, their density and age and how much the ages vary, shrubs,
  flowers, stones: the settings of each stroke; planting nothing clears it, the areas' vegetation
  too), ⌫ erase (what the brushes did there). A radius (**[** **]**), a strength and a falloff
  (0: a hard edge). The stroke is previewed over the ground as you draw (its cells, coloured by the
  tool) and applied when you let go: one undo step, the scene rebuilt once.
- **Route features** (the Route and Railway tools; models/routeNet.js): how many **lanes** it has
  (1: one way), its **height** in metres above the base (above 0.5: a bridge, so another route
  crosses underneath; below −0.5: an underground way), a **bus** or **train** station at its
  ends, a **roundabout** at its waypoints (a ring with one arm per route meeting there), a
  pedestrian **crossing** (the route splits in two with a crossing waypoint in the middle),
  **streetlights** along its right side or down its middle, **waypoints** every ~15 m for the
  AI, and a named **showcase object** at its first waypoint. The routes become one waypoint
  network (models/routeNet.js): two routes that cross at different heights pass over and under
  one another (no junction), and the network drives the AI's routing (ai/carDriver.js
  `planRouteNet`), the city's traffic (city/life.js `routeNetFromCityLayout`, city/traffic.js
  `planRoute`) and the HUD's mini map (ui/routeMinimap.js). The network's showcase objects are
  real meshes in the scene (render/routeProps.js): streetlight poles with lit lanterns along the
  routes, bus shelters and stop signs, train station platforms with a canopy, building and its
  named sign, crossing and roundabout signs, and the route's showcase object by name (bus stop,
  train station, streetlight, sign, billboard, bench, fountain, statue, flag, kiosk, arch, planter,
  bin; any other name is a sign with that name on it). The mini map marks each showcase object in
  its kind's colour.
- **⛙ Road**: click the points of a road or path, **Enter** (or a double click) lays it: a strip of
  its surface (gravel, paving, soil…) and width, the ground across it levelled to its line (that line's
  height smoothed along it), blending back over its shoulders, its vegetation cleared. Backspace
  takes back the last point, Esc drops it.

Under the tool's settings: **Water level** (the level painted water stands at: a painted pond is dug
at least 40 cm under it; the base surface's water or lava), **Ground** (the terrain's own size, base,
surface, grass), **Brush layer** (how many cells are shaped, painted, planted; clear it).

**🗺 Map** (M; PLAN3 CW, editor/topoMap.js): a topographic map over the ground, in the top view and
the tilted one: contour lines every *interval* metres (every fifth an index contour, darker), traced by
marching squares over the terrain's height field and draped at their own heights; the ground coloured
by its height (green lowland to white peaks, water blue by its depth), or by what it is (its surface),
or lines only; each tree a dot of its group's colour (needle, broadleaf, jungle and palms, the
undergrowth); a legend at the bottom right. Drawn again whenever the terrain changes.

**🌬 Wind** (W; PLAN3 DE, editor/windMap.js): the wind's direction and strength over the terrain, on
the map (top view: flat over it, on top of everything) and in the tilted 3D view (at *Height over the
ground*, the arrows tilting with the air's rise and fall, hidden behind the hills). As **arrows** on a
grid (*Spacing*), each as long as its wind is strong against the strongest there, or as
**streamlines** that follow the wind from seeds round the hills and through the gaps (both ways, a
midpoint step), coloured by speed on a Beaufort ramp (calm blue, breeze green, strong breeze yellow,
gale orange, storm red, hurricane magenta) with its legend beside the map's. The wind is the
simulation's air (sim/airAt.js: its grid's velocity, the lee of a hill, the gaps, a tornado's hose)
where it has it, else the weather's at that height (its profile over the ground); drawn again twice a
second while ▶ Weather runs and whenever the weather panel changes. A redraw costs ~1–3 ms (arrows) to
tens of ms (streamlines) on the main thread, nothing while it is off.

**☁ Weather** (PLAN3 CW): the scene's wind and its direction, rain (snow at ≤ 0 °C), temperature,
humidity, sunshine, fog, time of day and season (a season sets its typical air and sun), set in the
Terrain panel and put into the simulation and the view at once (no rebuild: main.js
`applyWeather`). **▶ Weather** runs the simulation here at *Run at* × real time (the snow building
and melting *Snow faster* × more): the trees and grass sway in the wind, the rain falls and wets the
ground, snow builds up; **⏸** stops it, **⟲ Back to the ground as edited** rebuilds the world as it
was. The weather is saved with the scene (not an undo step).

**Areas with a character and the new grounds** (PLAN3 CW, see [*Terrain*](world-and-places.md#terrain)):
an area's *Character* (volcanic: its heat and vents; eternal snow: the snow line and the glacier; a
boulder field: how many, their size and spread), the desert's dunes, a beach's fall; the presets
*+ Volcanic*, *+ Snow peak*, *+ Boulder field*, *+ Needle forest*, *+ Broadleaf wood*, *+ Jungle*,
*+ Hot spring*, *+ Desert*, *+ Beach*, *+ Reef*. The Paint brush paints the new grounds too (white and
black sand, pebbles, desert, beach, sea grass, kelp, coral, seaweed, hot spring, glacier, hot ground);
the Plant brush has the three **forests** in one click (needle: spruce, fir, pine, larch over juniper
and ferns; oak and mixed broadleaf: oak, beech, maple, birch, plane over shrubs and ferns; jungle:
the jungle giant on its buttress roots with lianas hanging from its limbs, kapok, fig, palms, tree
ferns over ferns and banana plants; and, PLAN3 DE, the bamboo grove: clumps of bamboo every ~2.5 m
over a few ferns, *+ Bamboo grove* among the presets). New kinds: beech, jungleGiant, banana, fern,
bamboo (models/treeKinds.js),
the undergrowth's mixes (models/vegetation.js `SHRUB_MIXES`, a shrub kind `mix: jungle`).
On a taken-over ground they are laid in place like a stroke (models/terrainRebuild.js compares the
heat and the snow kept too; the geothermal sources are replaced as a set); a boulder field adds
objects and rebuilds the scene.

**Bamboo** (PLAN3 DE; models/tree.js `bamboo`, render/trees.js): a tree object of kind `bamboo` is a
clump of culms (its *Main branches*: 9 by default) from a small disc of rhizome, each its own height and
thickness, leaning out a little and bowing at the top. A culm is jointed: internodes ~10 cm at its foot,
~40 cm at mid height, shorter again up top; each bark segment is three internodes with its foot on a
node, so the culm's shader (`BAMBOO_SIM_GLSL`, in place of the bark's) rings each node (a darker raised
ring, a pale band of wax under it) and colours the culm smooth, waxy green to olive by its age, streaked
along its length, browner low in the clump's shade. Hollow (a third of a solid stem's wood): it burns
quickly, a crown fire running from clump to clump through the leaves; charred culms snap (willow's
wood). From every other node of its upper part a thin branch, alternating sides, with a spray of leaves
(`bamboo` leaf cards: fans of five to nine narrow lance leaves hanging from thin twigs); a plume at the
tip; evergreen (sim/foliage.js). The clump sways ×2.6 a tree's (`uSwayK`). Drawn as every tree is:
instanced with the others of its kind nearby (TreeBatch), the leaf cards thinned and enlarged with the
distance, the culms kept far off where a tree's twigs go (`culm` segments).

What the brushes do is the terrain's **brush layer** (models/terrainLayer.js), its `params.layer`,
saved with the scene: a grid over the terrain (half-metre cells, a metre over a big one) of height
deltas (cm), painted surfaces (a palette of surface names) and painted vegetation (the strokes'
settings), each run-length coded as text. models/terrain.js applies it when the terrain builds,
after its areas: the deltas laid smoothly over the ground, the painted surfaces put; the
vegetation is scattered with the areas' (models/voxelizer.js expandVegetation), a planted cell's
replacing the areas' there. A terrain made larger keeps its strokes in their place. In Edit world a
selected terrain's properties have **⛰ Open in Terrain mode**.

### A reef painted under water (PLAN3 HG)

The **🪸 Reef** brush (Terrain mode's tools) and an area of character **Reef** (the *+ Reef* preset)
make a reef where there is water, the sea's or a lake's; on land they do nothing and say so ("⚠ A
reef goes only under water…"). Under its stroke the bed is lowered to the reef's flat (*Depth*, 2.5 m
under the surface by default), rocky outcrops rise from it (a noise), a crest stands along its
seaward edge (*Crest*, m over the flat, where the ground falls away deeper than the flat) and its
edge falls to the deep water as it was. Its zones are painted as it goes: coral on the crest and the
outcrops, white reef sand on the flat, sea-grass meadows in patches, kelp on the slope
(models/reef.js `reefCell`). A stroke over a reef already painted adds to it (one reef, its box and
area grown). *Life* scales its sea life: a population of kind `reef` (fish schools, a grouper, an
octopus, crabs, jellies, rays, a shark on a big one), by its area (models/reef.js `reefLife`), saved in
the terrain's layer (`params.layer.reefs`) or the area, laid out only when the eye (you, or the
camera) comes within 70 m of it and taken away past 1.5 × that (sim/seaLife.js `spawnNear`). The
Reef scene is a terrain like this now (models/reef.js `reefTerrain`; the old `reefCoast` model is
gone). The assistant does it too: *placeReef* ("put a reef off the beach": the shallows off the
nearest beach found, a strip along the shore; or at a point), refusing on land.

**Its bed** (render/underseaDressing.js, its shapes render/reefMeshes.js): on the sea grass eelgrass
and turtle grass mixed patch by patch, in tufts of narrow blades (5–12 mm wide, 20–60 cm tall) from
one base, curved and leaning, tapered to a point, green to olive to brown with paler tips, a little
light through them; kelp on the slope; sea whips among the coral. The coral on the rock: brain corals
(a lumpy dome, meandering ridges and grooves), staghorns (forking, tapering branches, paler at the
tips), table corals (a plate on a short stem) and sea fans (set across the current); the reef's sea
life draws its coral and sea grass with the same shapes. On the bed, by its zones, shells at their
own sizes (cowries 2–8 cm, conches 10–30 cm, clams, scallops, urchins' tests; half sunk in the
sand, spotted, banded, ribbed), coral
rubble, sponges and stones: each kind a geometry of the Objects library's *nature/sea/sea-bed* (its
figure.glb, with each kind's sizes, colours and zones: render/coverFigures.js, FEAT-200) and one instanced
mesh. Their sim materials: the shells, the tests
and the rubble are calcium carbonate, the sim's `stone` (limestone); the sponges `foam`; the sea
grass `seagrass`. The blades move with the water: they lean downstream in the current
(`world.sea.current`, a river's or a whirlpool's where the eye is), flutter, and swing back and forth
with the surge of the sea's biggest wave (more in shallow water), each by its own stiffness.

**Levels of detail** (render/coverLod.js; the quality tier's `seabed` and `grassLod`): the sea's
blades and the land's grass tufts in full near the eye, a share of them a simpler mesh further (a
sea-grass tuft of five blades of two rows; a land tuft of seven blades tinted by its kind), a smaller
share a card further still (three blades of one row; two crossed quads), so a meadow or a sea-grass
bed fades into its ground instead of ending at a line; the coral heads in full within `coralNear` m,
a share of them simpler to `coralFar` m; the reef bed's things within `bed` m. Ultra reaches furthest
and keeps the most; lowest the least.

## The AI assistant (🤖 Assistant: Ollama and MCP; PLAN3 FM)

Ask a model about what is marked in the editor ("what is this?", "paint this wall as brick", "place a
broadleaf forest at 20, 30", "make a clip of him climbing", "make it rain at dusk") and let it act through
the editor's own commands. Every change is a **preview** first (a cyan ghost in the view, red for what
would go, and a card with what would change); applied, it is **one undo step** (Ctrl+Z, or the `undo` tool).
Nothing leaves the machine: the pane talks to Ollama on 127.0.0.1, the MCP bridge listens on 127.0.0.1 only.

```
  Ollama (127.0.0.1:11434) ◀─ /api/chat, tools ─▶ 🤖 Assistant pane ─┐
                                                                     ├─▶ AssistantApi ─▶ the editor's commands
  Claude Code / Claude Desktop / an Ollama MCP client                │   (assistantApi.js)  (snapshot, rebuild, undo,
     │ MCP, JSON-RPC over stdio                                      │                       the Terrain strokes, the
     ▼                                                               │                       libraries, the film script)
  scripts/mcp-server.mjs ── 127.0.0.1:5245, token ── SSE + POST ─────┘
```

**The pieces**

- `src/editor/assistantTools.js`: the one table of tools (name, title, description, JSON schema, kind:
  `read`, `view` or `edit`), as data, shared by the page, the Ollama pane and the bridge (`mcpTools`,
  `ollamaTools`, `checkArgs`).
- `src/editor/assistantApi.js` `AssistantApi`: the tools done in the page. An edit plans its change on a copy
  of what it changes (the scene as undo keeps it, the agents' or clips' library) for the preview (`changes`:
  the fields before and after; `ghost`); applied, the same plan runs on the real thing between the editor's
  `snapshot()` and its `rebuild()` (a library: an undo entry of its own, `Editor.pushUndo({ undo, redo })`).
  `api.call(name, args, { source })` → the result, or `{ error }` (arguments checked against the schema).
- `src/editor/assistantPane.js`: the pane (🤖 Assistant in the top bar, `editor.openAssistant()`); the chat,
  each tool call, the preview cards with Apply / Discard; the bridge's port and token, Connect.
- `src/editor/assistantOllama.js`: Ollama's `/api/tags` and the tool loop on `/api/chat` (`chatLoop`), the
  system prompt with the selection; a base that is not this machine is refused.
- `src/editor/assistantBridge.js` and `scripts/mcp-server.mjs`: the MCP server (stdio, newline-delimited
  JSON-RPC 2.0: `initialize`, `tools/list`, `tools/call`, `resources/list`, `resources/templates/list`,
  `resources/read`, `ping`; protocol 2025-11-25 … 2024-11-05) and its bridge to the page: the page opens
  `GET /page/events?token=…` (server-sent events: the requests) and answers on `POST /page/reply`
  (`X-Engine-Token`). The token is random (or `--token`, `ENGINE_MCP_TOKEN`); a request without it, from
  another host name (DNS rebinding) or another site's origin is refused; the server binds 127.0.0.1 only.

**The tools**

| Kind | Tools |
| --- | --- |
| read | `getScene`, `getSelection`, `describe` (an object's parameters with their options and ranges), `listObjectTypes`, `listAgents`, `getAgent`, `listMaterials`, `listClips`, `getFilmScript`, `getWeather`, `screenshot` (a JPEG of the view), `help`, `listAnnotations`, `getAnnotation`, `listExamples`, `exportItem` (the library files: below), `getObject` (the 📦 Objects' object: below) |
| view | `select`, `setMode`, `setPanes`, `play`, `pause`, `undo`, `redo`, `applyPreview`, `discardPreview`, `setObjectView` |
| edit | `placeObject`, `moveObject`, `deleteObject`, `setParams`, `setMaterial`, `paintTerrain` (raise, lower, smooth, flatten, noise, paint, vegetation, erase), `placeForest` (needle, broadleaf, jungle, bamboo: the Plant brush, or a vegetation patch without a terrain), `setWeather`, `setTime`, `setAgentKit`, `setAgentBody`, `setAgentVoice`, `makeClip`, `editFilmScript`, `addAnnotation`, `replyToAnnotation`, `resolveAnnotation` (the notes: below), `openExample`, `importItem` (the library files: below), `editMesh`, `previewBoolean`, `importTexture`, `setMaterialLayers`, `unwrapUV`, `remesh`, `quadRemesh` (the 📦 Objects: below) |

**The 📦 Objects' tools** (PLAN3 GE; editor/assistantObjects.js, the group `objects`): on the object open in the
Objects module, or one of its library named by `object` (its id or name: opened there).

| Tool | Kind | What |
| --- | --- | --- |
| `getObject` | read | its faces, size, uv islands, regions (sim material, look, maps, material layers), the section and view; the library's objects |
| `setObjectView` | view | the module shown on it: its section, view mode (shaded, wire, shadedWire, xray, flat, normals, clay, checker), the camera (front, back, left, right, top, bottom, threeQuarter) |
| `editMesh` | edit | an Edit operation (extrude, inset, bevel, bevelEdges, loopCut, merge, delete, fill, mirror, move, scale, origin, knife, bridge) on faces picked by `select` (all, facing a direction, in a box, a region's, by number) |
| `previewBoolean` | edit | add, subtract or intersect a primitive at its middle, turn and size (one number or one per axis); the stage's ghost set to it |
| `importTexture` | edit | an image (a data URL, base64, a URL the page fetches) into a region's slot, its tint, tiling, a slot's own tiling |
| `setMaterialLayers` | edit | a region's stack: the whole (`layers`), `add`, `remove`, `set` (a layer's kind, colours, blend, opacity, mask with painted dabs, decal) |
| `unwrapUV` | edit | smart, box, planar, cylinder, sphere |
| `remesh` | edit | voxel (closed, at a voxel size) or decimate (to a face count); symmetric; a normal map baked from the original |
| `quadRemesh` | edit | clean quads along the shape at a face count; symmetric, the sharp edges' angle, all quads; the original's detail baked as a normal map |

Each edit is planned on a copy of the mesh and **shown on the Objects' stage in its place** (the preview;
`stage.previewMesh`), nothing changed; applied, the mesh goes in as one step of the Objects' undo and one of
the editor's (the `undo` tool, Ctrl+Z puts the mesh before it back). An object without uv is unwrapped
(smart) before a texture or a layer.

Object ids are the editor's numbers (depth first, as the outliner lists them); left out, the selection.
Positions are world metres. An edit without `apply: true` changes nothing; `applyPreview { previewId }`
or the same call with `apply: true` does it. The bridge adds `bridgeStatus` (connected?, the port and
token). Resources: `engine://scene`, `engine://selection`, `engine://film-script`, `engine://annotations`, `engine://help`,
`engine://help/{topic}` (help.html, read by the bridge itself).

**Setting it up**

1. *Ollama*: install it (ollama.com), start it (the app, or `ollama serve`), pull a model that can use
   tools: `ollama pull qwen2.5` (or `llama3.1`, `mistral-nemo`). Open the editor, 🤖 Assistant: the pane lists
   the models (⟳ again), pick one, ask. Not running: the pane says so. The editor served from an address that
   is not localhost or 127.0.0.1: start Ollama with `OLLAMA_ORIGINS` set to it. "Apply the model's changes
   without asking" gives the model `apply` (and `applyPreview`); off, you apply its previews.
2. *Claude Code*: `claude mcp add engine -- node <the project>/scripts/mcp-server.mjs` (a port of its own:
   `-- node … --port 5300`). Start the editor (`node scripts/serve.mjs`), 🤖 Assistant › 🔌 MCP bridge: the port
   and the token the bridge printed (in `claude mcp` logs, or ask Claude to call `bridgeStatus`), Connect.
   A fixed token instead: `claude mcp add engine -e ENGINE_MCP_TOKEN=<yours> -- node …`.
3. *Claude Desktop and other MCP clients*, including those that drive an Ollama model through MCP (ollmcp,
   Open WebUI through mcpo, …): the same server in their config,
   `{ "mcpServers": { "engine": { "command": "node", "args": ["<the project>/scripts/mcp-server.mjs"] } } }`.
4. "Confirm each change" (the bridge's section) makes an edit a client asks to apply at once wait for your
   Apply in the pane.
5. *A small model* (PLAN3 GG): `--tools look,objects` (groups and tool names, comma-separated; `bridgeStatus` is
   always there) sends only those; `node scripts/mcp-server.mjs --sizes` prints each group's size (its tools/list
   JSON at ~4 characters a token: look 1 050, objects 2 450, scripts 6 350, all 102 tools 26 200 after PLAN3 GH trimmed every group; `--ollama <model>` counts them in that model’s own tokens, scripts/toolTokens.mjs). Started with a
   subset, the server also offers `loadTools` and `unloadTools` (`groups`: an enum of those not loaded, or loaded):
   the list changes while connected, `tools.listChanged` is true and `notifications/tools/list_changed` follows the
   call's answer; a tool not offered is refused with the group that has it. `--no-load` (or `ENGINE_MCP_LOAD=0`)
   leaves them out, for a client that lists its tools only when it connects: Continue
   (.continue/mcpServers/engine.yaml, docs/local-ai-continue.md).

Room left for [FEAT-4](../plans/features-plan.md#open-requests) (was TODO 49; models from text or photos: `edit` tools on the model library, reviewed step by
step as previews are). Not done: rigging a model ("rig this" can set an agent's kit, body and voice and select
him in the Rig; the Rig's skeleton fitting is not a tool), streaming replies. (A clip's poses are keyed by
`keyClip`: PLAN3 FT, below.)

**The studio tools** (PLAN3 FR, src/editor/assistantStudio.js; the MCP test drive scripts/mcp-showcase.mjs builds a
whole scene with them alone, docs/showcase/rescue-team-script.md). In the same table, previewed and undone as the
others (a library's edit its own undo entry, the scene's a snapshot):

- *A scene from nothing*: `newScene` (name, world size, voxel, ground; undo brings the old one back), then
  `placeObject` (a `terrain` with its `areas`: hills, a pond, a levelled yard; a house), `paintTerrain`,
  `placeForest`; `exportScene` (the .scene.json) and `loadScene` (one opened in its place: a client keeps its work
  between sessions).
- *People*: `newAgent` (a copy of another agent or a preset; a dog of a breed); `designBody` (sim/bodyDesign.js's
  handles: a whole design or a random body, the skeleton's factors, build and definition, body fat, muscle per group,
  fat per region, age, posture and asymmetry, the skin's veins, tendons and scars); `sculptBody` (the Rig's sculpt
  mode's brushes on his skin, at a bone seen from a side, dabs along a line, mirrored: applied live in the sculpt mode,
  kept in his body's sculpt); `setAgentLooks` (his looks, his groom merged region by region, his face's sliders merged;
  a dog's fields) and `listLooks` (every field, slider, template, cloth, print and breed with its range);
  `dressAgent` (garments from their templates, cut on his body by patterns: a cloth, colours, a print, ease, layer);
  `setAgentSkills` (a preset tree, nodes added with what they need, taken away with what needs them) and
  `listSkills`.
- *Groups*: `makeGroup` (made, or the one of that name changed: kind, side, members, formation, behaviour) and
  `placeGroup` (the group as one object in the scene, its agents' definitions copied in).
- *Seeing it*: `showAgent` (an agent on the Rig's stage: his layers, from the simple shapes (a capsule on each bone)
  through the skeleton, the muscle, him bare, to his clothes and his kit; the far or the close rung; a shot: full,
  three-quarter, upper, face, hands, side, back, feet; turned; a clip played or held: the body's triangles reported);
  `setCamera` (the view's camera, the world's or the Rig's); `listPeople` (who is in the world, where, doing what: the
  names a film's script takes; dogs too) and `groundAt` (the ground's or a floor's height at points).
- *A movie*: `addShot` (a film camera aimed at a point, its lens, grade, grain, depth of field, shake and move, laid on
  the place's movie timeline), `editFilmScript` (its beats and cues: walk, run, put, play a clip, say; a dog cast by
  name), `playMovie`; `record` (start, title, pause and resume, stop: the view to a WebM movie by WebCodecs, on the
  movie's own clock, cinema/recorder.js and cinema/webmWriter.js), `wait` (the page's or the movie's seconds; the camera
  orbited or dollied meanwhile; until the scene is all in: `ready`), `getRecording` (the movie in base64 pieces).
- The bridge waits up to 10 minutes for the long ones (wait, record, showAgent, sculptBody, a new scene, a group placed).

**The authoring tools** (PLAN3 FT, src/editor/assistantAuthoring.js: what the MCP test drive found missing), in the
same table, previewed, one undo step each:

| Tool | What it does |
| --- | --- |
| `sculptFace` (edit) | The sculpt mode's brushes on his face at its spots (forehead, brow(L/R), eye, underEye, noseBridge, nose, noseTip, nostril, cheek, cheekbone, upperLip, lowerLip, mouthCorner, chin, jaw, temple, ear), in the head's own frame, mirrored; a face preset first (`preset`). Applied live in the Rig's sculpt mode, kept in his body's sculpt. |
| `groomBrush` (edit) | The Groom tab's brushes (comb a way, grow, cut, fill, thin, clump, curl, straighten, paint a colour, pattern, reset, mask, unmask) at the scalp's, brows' and beard's spots or a point of his head; mirrored. In the groom's own space: no figure needed. |
| `getGarment` (read), `editGarment` (edit) | A garment's pattern: its panels' points and edges (length, bulge, pinned, sewn), its seams; set its cloth, colours, print, ease, layer (or a library material), move, insert and delete points, an edge's bulge, a dart (its legs sewn), sew, unpick, pin, live, place, add (mirrored) and remove panels, reset, take it off. |
| `getClip` (read), `keyClip` (edit) | A clip of your own: each bone's keys [t s, x°, y°, z°], the root's, its events; set, delete and move keys, ease a key (hold keys either side), the root, events, its length, loop and blends. |
| `setAgentSculpt` (edit) | A human from an archetype's sculpt (soldier … horseArcher): his body, looks, clothes (which of them), his archetype; `newAgent { sculpt }` too. |
| `editGroup`, `deleteGroup` (edit) | A group renamed, its kind, side, unit, notes, members added, taken out, counted, its formation and behaviour; a group deleted. |
| `showAgent` (view) | Now a dog or an animal too: its stand-in on the Rig's stage, framed from its side. |
| `makeMaterial`, `deleteMaterial`, `assignMaterial` (edit) | The material library (render/materialLibrary.js; `listMaterials` lists it): a look kind, colour, roughness, metal, a procedural pattern (render/pbr.js) at a scale, detail maps (dirt, wear, moss, relief); put on an object (its material parameter's nearest option and its colour), the terrain (its surface, or painted at points), a garment (its cloth, colour, print). |

**The script tools** (PLAN3 FT, src/editor/assistantScripts.js): every script the engine plays, its steps and its
events, created, read, changed, deleted and played. The kinds: `film` (a sequence's script of the place's movie, by
the sequence's name), `sceneFilm` (the scene's own film: the intro's, the office raid's), `story` (a storyline of the
📖 Story library, its id or name), `conversation` (a storyline's, `storyId/convId`). Their steps: beat, cue, action;
node; line, reply. Their events: `beatEnd` (a beat's `until`), `cueTrigger` (a cue's `at`: a time or a condition),
`mark` (a film's marks on the world's events), `edge` (a story's: from, to, when, and its set and action), `reply` (a
reply's condition and effects).

| Tool | What it does |
| --- | --- |
| `listScripts` (read) | Every script: the movie's sequences and whether each has a script, the scene's film, the stories and their conversations; which steps and events each kind has. |
| `getScript` (read) | A script's data and its steps listed flat, each with its ref (`{ beat, cue, action }`, `{ node }`, `{ line }`, `{ reply }`). |
| `listScriptEvents` (read) | What it waits on (triggers) and what it fires (emits: marks, flags, sounds, effects; a story's actions and texts; said, talkEnded), with the words each takes. |
| `createScript`, `updateScript`, `deleteScript` (edit) | A script made (a copy of another), its own fields changed (a film's name, active, look, hooks; a story's name; a conversation's with, place, start), deleted (a film's whole sequence with `sequence: true`). |
| `addScriptStep`, `updateScriptStep`, `deleteScriptStep`, `moveScriptStep` (edit) | A step added (where among its siblings; a node after another on a condition; a line after another), its fields changed (null: taken off), deleted, reordered (a cue to another beat or time). Action kinds and conditions checked. |
| `setScriptEvent`, `deleteScriptEvent` (edit) | An event set (made or changed) or taken off. |
| `playScript` (view) | Played from a step (a beat, a node, a line) or stopped: a film's on the place's world (the movie's cameras when it has clips), the scene's film (the intro's player when the scene is a film), a story on the story runner, a conversation opened. |
| `getScriptState` (read), `fireEvent`, `chooseReply` (view) | Where it is (a beat, its flags and marks, the lines said; a node, its path; the line and the replies offered); an event put into the running world; a reply chosen. |

**Library files (PLAN3 FW: editor/assistantLibrary.js)** — an agent, a group, an object or a story as its file,
as the modules' File menus have them (*Library files*, above):

| Tool | What it does |
| --- | --- |
| `listExamples` (read) | A kind's examples as File › Open… lists them (`agent`, `group`, `object`, `story`; `scene`: the example projects): id, title, category, summary; `query` narrows them. No kind: every kind's ids. |
| `exportItem` (read) | An item as its file (`fireSim.item`: its deps with it, an object's files in base64), by `kind` and `name` (left out: the module's selected one, else the whole library), or `all: true`. |
| `openExample` (edit) | An example (`kind`, `id`) into its library, what it needs with it, then selected in its module. |
| `importItem` (edit) | A file (exportItem's, a `.agent.json` …, or an older one) into the libraries. |

Both edits are previewed (what comes in, what is renamed or replaced) and applied as one undo step over every library
they touch (agents, groups, stories, clips, the archetypes' adjustments, and the objects they bring: an undo takes them
out of the store again). A name taken by a different item: `onClash` `rename` (keep both: the default for the file's
own item), `replace`, `skip` (the default for what it carries: yours kept).

The film scripts are the scene's (one undo step as any scene edit); the stories the Story library's (an undo entry of
their own). `scripts/mcp-script-check.mjs` (an MCP client over stdio) checks every kind's create, read, update, delete,
reorder and run through these tools in the page, and `--authoring` the authoring tools on the Rig.

### Annotations (📌 Note; PLAN3 FN)

Notes placed in the world and the editor, for the user and the assistant: pinned to an object (it follows
it), a place on the ground, a part of a rig, a moment of a clip or the film; a short text and, if wanted, a
sketch. Kept with the scene; the assistant reads them with what they point at, answers or acts on them, and
leaves its own (a `question` where it is unsure, a `done` mark where it changed something).

- **The data** (`src/editor/annotations.js`, no DOM, no three.js): `scene.annotations`, an array, left out
  while empty (an old scene file loads and saves unchanged; `editor/sceneFile.js` carries it as any field of
  the scene, a project's scene file too). A note: `{ id: 'n3', target: { kind, ref, offset, part?, time?,
  place? }, position: [x, y, z], text, sketch: { strokes: [[[u, v]…]…], size } | null, author: 'user' |
  'assistant', status: 'open' | 'question' | 'done', created, updated, thread: [{ author, text, at }] }`.
  Kinds: `object` (ref: the object's `uid`, a field the note gives its node, kept in the file; offset in its
  frame, turned with it: `notePosition`), `terrain` (on the ground at `position`, re-read from the voxels:
  raised or dug, it stays on it), `point`, `rig` (ref an agent, part a bone or region: `RIG_PARTS`), `clip`
  and `film` (ref, time). `place`: the zone of a world of places. A sketch's strokes are u, v in −1 … 1 in
  the note's own plane, a square facing the eye. A duplicated object loses its uid (`stripUids`): the notes
  stay with the first. The object deleted, its note stays where it was last seen.
- **Undo**: `changeNotes(editor, label, fn)`: fn changes a copy of the list, which is put in place whole;
  one entry of its own on the editor's stack (`pushUndo`), the world not rebuilt. The assistant's note tools
  are `edit` tools of the same kind as the libraries' (`LIBRARY_TOOLS` 'notes'): previewed (what would
  change, a ring where it would go), applied as one such step.
- **In the editor** (`src/editor/annotationsUi.js`): 📌 Note in the Scene's tools, then a click on an object
  or the ground (the view's own pick); the note's panel (text, ✎ Sketch, status, the thread and a reply,
  Save, ✔ Done, ✕ Delete, ⌖ Go to). The pins: a sprite of the label (its mark, its text's start, the sketch
  over it), its foot on the point, `pinSize`: 0.45 m + 3 cm a metre away (at most 3 m), hidden past 90 m;
  three culls each by the eye's frustum; one behind the voxel world is drawn faint (render/culling.js
  `rayBlocked`, the occlusion's own ray, a few pins a tick, those in the eye's frustum `EYE`); a click on a
  pin opens it. The list under the objects in Edit world, filtered by status and author; a click flies the
  camera to the note. Every 120 ms the pins follow their objects and the list notices a scene opened or
  undone to.
- **The assistant**: `listAnnotations` (status, author, near an object or a point), `getAnnotation` (the
  note; `about`: the object described in full, the rig part, the moment; and the selection; no id: the open
  note nearest the selection), `addAnnotation` (on an object, at x, z, on a rig part, at a clip's or the
  film's moment; authored `assistant`, a `question` by default), `replyToAnnotation`, `resolveAnnotation`.
  The open notes near the selection (the nearest 8 within 25 m, else the first 8 open) go into the Ollama
  pane's system prompt (`AssistantApi.annotationsContext`); the bridge serves `engine://annotations`
  (listAnnotations).
- **Left**: a rig part's and a clip's or the film's notes are kept, listed and read by the assistant, but
  not drawn on the Rig's stage nor on the timelines yet; the sketch is drawn on the pin's label, not as
  strokes in the world; pins are shown in Edit world and the Terrain mode, not in Play.

## Known limits

What the editor, the films and the game layer do not do yet (moved from docs/TODO.md on 2026-11-28;
the ones to act on are also items in the three plans indexed by [docs/TODO.md](../TODO.md)).

- The rigged parts (PLAN3 DA): the world draws a double door as one leaf (its clip times only; the
  Rig draws both); the car's back doors, boot and bonnet, the van and the tank's hatches are panels
  over the mesh, not cut from it; the person on a two-actor clip goes along a straight line from his
  stand to the seat (in, up, turn), his hands not pinned to the handle; the films' and Play's figure
  cues play only for custom clips and edited built-ins (the built-ins as made have none); an imported
  file is decoded on its first play (a moment's delay); the tank crews and the frigate's boats keep
  their own ways aboard.
- The intro movie (?scenario=intro, [PLAN3 phase BM](../plans/PLAN3.md#phase-bm--the-intro-movie),
  [editor-and-tools.md](#the-intro-movie-srcintro)): seen in stills headless
  (the dock, the kraken, the wreck, the morning), not yet played through at speed on a GPU (the full
  figures; whether the smooth surfaces are meshed in time for a cut: a still taken too soon after a
  jump shows Wreck Point's rocks as voxels). Its sound (audio/introSound.js: each beat's
  ambience, the guns, the kraken) is synthesised and not yet heard; under each line a voice's babble, no recorded speech, and the dialogue box shows the lines. The passengers walk straight lines between
  their spots. The cuts hide the warping off the quay and the closing of the range (the ships are
  put there). The broadsides are scripted and the captains' own fire comes on top. The lightning
  bolts are drawn but strike nothing. Wreck Point is a separate islet: from its beach the isle
  is only its distant stand-in, and nothing takes you off it yet. Your walk-through figure is the
  walk's own, not the film's townsman.
- The intro's own storm beat not captured again (its load is over the browser lock's 5 min); the
  black band at the horizon under a flash mended by the fog's colour but not seen again.
- The intro's jump back keeps the dock's surface and props; the trees, the crowds' figures and the
  frigates' drawings are not kept by place (view.setWorld's ~1 s); the tier stepped down to the
  lowest by itself mid-film.
- Jumping back in the intro after the wreck beat: the ship's battering (masts lost) is not mended.
- Film cameras: one track only; a dissolve needs touching clips; framing ignores roll.
- Models from real 3D files (PLAN2 L): no online source yet (Poly Haven, Sketchfab need an account or
  an API key; the library's Online sources area waits for one); a box or a hull collision is all of
  the one material most of the model is (voxelised keeps each part's); a model is one object (its parts
  do not come apart as objects of their own, only as its voxels' pieces); its shape is at most 64
  cells along its longest side; an OBJ's textures (.mtl maps) load after its picture is rendered.
- Undo: the editor's and the Terrain mode's, whole-scene, 60 steps; the Story and the Rig's panels
  have none of their own (the Rig's clip edits have theirs: rig/clipHistory.js).
- Saved games, what is left (PLAN3 phase BU): only the place you are in is saved (the other places
  of a world you went through are built again as they started); a function an agent holds that
  captures something (a "then" when he gets there, other than the squad's named ones) is lost (he
  arrives and does nothing more); a jet you fly is not boarded again (you stand by it); a save is the
  whole world's fields, gzipped (~1 MB for a small scene, more for a large one; written on the main
  thread). The walk's on-screen state (the mask's cracks, messages) is not saved. In the browser
  (headless, the machine at 100 % CPU) the snapshot took 0.3 s and its gzip 0.8 s (squadRange, 13 MB
  raw, 0.5 MB saved), but IndexedDB was slow: a first read 33 s, a write 3 s (the slots' list is now
  copied to localStorage); a load was not timed to its end and the Saves / Access tabs, the loading
  screen and the profiler were not seen. Look at them in a browser on an idle machine.
- Gamepad: no vibration; the frigate's helm and the train's cab read keys only (not analogue).
- Localisation: English and Dutch for the game menu, saves, loading, subtitles and the profiler;
  the editor's panels, the HUD's messages and the agents' lines are English only.
- Subtitles show the radio, shouts and your replies; a talk's own lines are in the dialogue box.
  The colour-blind palettes recolour the interface, not the world (the soldiers' sides, the heat
  view).
