# Films: cameras, the movie, scripted films, looks and drawn tracks

The engine makes its films with its own systems, not videos: film cameras placed in the world, a
**🎬 Movie** timeline per place that cuts between them, a **script** of beats and cues that moves the
world while the cameras film it, and **looks** (grades, drawn styles, lens effects) over the picture.
The two shipped films of places, the intro and the office raid, are this machinery driven by their
scene files. This page also covers the drawn tracks (patrols, rounds, routes) because a route can be
filmed in one click. Part of the [editor documentation](../editor-and-tools.md).

## Film cameras

**Edit world › + Add › Cinema › Film camera** puts a camera in the world (`public/library/models/camera.json`). It is an
object like the others: saved with the scene, in a place / zone, moved and turned with the gizmo (turn =
pan, *Tilt X* = tilt down, *Tilt Z* = roll). In Edit world it is drawn as a camera with its lens's
frustum, its keyframed path and the focus plane; never in Play or in the movie. Its properties, in folders:

- **Lens**: presets 14 / 24 / 35 / 50 / 85 / 135 / 200 mm; fisheye 8 mm (a wide view bent back by strong
  barrel distortion); anamorphic 35 / 50 mm (2× squeeze: twice the width of view, oval bokeh, blue
  horizontal streaks, a 2.39:1 frame); or any focal length on a sensor (Super 35, full frame, APS-C,
  Super 16, Micro 4/3, large format, IMAX, 2/3"). The field of view is worked out from them
  (`cinema/lens.js`). The frame: letterbox 1.33 … 2.76, or the lens's own.
- **Focus & exposure**: depth of field from the f-stop, focal length and focus distance by the thin lens
  (focus manual, on its aim point, or on the subject: a focus pull follows it); shutter angle and frame
  rate (motion blur: 180° at 24 fps is 1/48 s); ISO and exposure compensation (auto exposure, or the
  ISO / aperture / shutter triangle by hand); white balance (K) and tint.
- **Effects**: colour grade (neutral, warm, cool, teal & orange, bleach bypass, black & white, vintage
  film, day for night, night vision, thermal — the voxels by their heat, as Play's thermal camera), film
  grain, vignette, chromatic aberration, lens distortion, bloom / glare, anamorphic streaks, handheld
  shake (the dutch angle is under Aim).
- **Aim** (`cinema/aim.js`): **Pan** (0: along +z, 90: +x) and **Tilt** (up +) turn it live. The selected
  camera has an **aim handle**, a yellow ball where it looks: drag it onto a wall, a roof, a tree or into
  the air and the camera turns to it. **Looks at**: its own direction (pan / tilt), its aim point, what it
  follows, or any target in the list — the place's characters and vehicles by name (*Dragon (koi)*,
  *Helicopter 1*, *Alpha squad – man 3 (rifleman)*, *Boat 1*…) and objects aimed at before (*House 1*).
  **🎯 Aim at…** then a click in the view picks the character or vehicle nearest the click, else the object
  clicked (named, the exact spot kept, turning with it), else that spot of the ground. **Framing** keeps
  the subject on a third of the frame (left / right / upper / lower, or custom), drawn as thirds in the
  frustum. **Look smoothing** eases the aim after a fast subject. **Roll** is the dutch angle.
  **⤓ Keep this direction** turns where it looks now into its own pan / tilt.
- **Move** (`cinema/rig.js`): static; keyframes; dolly (forward / back); truck (sideways); crane (up,
  still looking at its target); orbit round what it looks at or follows; follow (behind) or track
  (alongside) with a lag; a path (below). **Follows** picks what its position goes with, from the same
  list or **🎯 Pick…** and a click (an object: orbit it), with an offset (distance back, height, sideways)
  and lag. What it follows and what it looks at are separate (follow the jeep, look at the dragon). In
  Edit world a green line links a camera to what it follows, a dashed yellow one to what it looks at. Old
  cameras keep their *subject by kind* and *which one*. **What is in the air** can be followed too
  (`cinema/followCam.js`): a round in flight (the bullet cam's), a grenade, a 40 mm grenade, a rocket, an
  arrow, a soldier's drone, by kind (*Subject by kind*: `bullet`, `grenade`, `gl`, `rocket`, `arrow`,
  `drone`) or by id (`grenade:1`), each faced along its way so *follow* rides behind it.
- **Path** (Move: *path*, `cinema/path.js`): **✎ Draw path**, then each click in the view adds a point
  (over what you click, *new points* m up; in the air at the last point's height). Drag a point (blue ball)
  to move it at its height, its white cone to raise or lower it; Del deletes the picked one; the points
  are listed with x, height, z to type. The curve is a centripetal Catmull-Rom spline (no loops where
  points bunch up), open or a **closed loop**, measured by arc length so a speed in m/s moves evenly — or
  **timed per point** (a time at each point, the others from the speed, an easing to the next). At its end
  it stops, loops or ping-pongs. It looks along the path (its tangent, or *look ahead* m further) unless
  its Aim looks at something; *banking* rolls it into curves as a plane turning at that speed would. A
  camera can travel **another camera's path** (*Path: Cam A's*), spaced by *start this far along* (m) or
  *start later* (s). A path can be **on** a moving thing (a ship, a helicopter, a car): its points are in
  that thing's frame. In Edit world the path is blue, the camera drawn where it is at the scrubbed time or
  the movie's playhead.
- **Keyframes**: scrub the timeline, frame the view, **◆ Set key here** (the view's position and aim
  relative to the camera object, so moving the object moves the whole path; plus focal length, focus,
  aperture and roll; with *Keys record the effects too* also grain, bloom, exposure, white balance…).
  Each key has an easing to the next (linear, ease in / out / in-out, smooth, hold); positions follow a
  Catmull-Rom spline or straight lines. **📷 Camera from view**, **⇢ View from camera**, **👁 Look through**
  (its picture with all its effects at the scrubbed time; Esc: back), **▶ Preview** (its move played).

## The movie of a place (🎬 Movie)

**🎬 Movie** (the Scene's tools in the top bar; `editor/cinemaPanel.js`) is the timeline of the place you
are in, saved with it as `movie` (`cinema/timeline.js`). A place has **sequences** (named; ＋ new,
⧉ duplicate, ✎ rename, 🗑 delete; the one marked *plays* is what ▶ Play movie and Play use), each a track
of camera **clips** under a time ruler (seconds of the movie, and below them in green, of the simulation
when it runs at another speed).

- Drag a **camera** chip onto the track to put a clip there, as long as the camera's move (or 4 s);
  double click a chip to put it at the playhead.
- Drag a **clip** to move it, its **edges** to trim it (trimming the start keeps its picture: it starts
  later in the camera's move). Clips never overlap: one dropped onto another goes into the nearest gap it
  fits. Everything **snaps** to other clips' edges, the playhead and a grid that follows the zoom (Shift:
  no snapping).
- The cut is at the clip's start; a gap is black. A clip's **badge** is how it comes in: cut, dissolve
  (from the clip right before it), fade through black (also out of and into a gap), or a wipe / iris
  (see [Techniques](#film-looks)); the yellow bar under it is the transition's length.
- The **playhead** (click or drag the ruler, or type a time in movie or simulation seconds) shows which
  camera is on and how far into its move; that camera is drawn at that moment in Edit world. **👁 Look**
  looks through it (scrubbing follows), **▶ Preview** plays the sequence from there with its cuts and
  dissolves (the world stands still), **✂** cuts the clip there in two.
- **☰ List**: every clip with its exact times to type — camera, start (s of movie or of simulation),
  length, from when in its camera's move, its transition and how long.

Per sequence: the world's speed while it plays; **cuts on** movie time or simulation time (a cut lands on
the simulation's time however fast it runs, for a cut that must meet an event); fades in and out; from the
scene's start. **▶ Play movie** switches to Play, hides the UI, runs the simulation and cuts between the
cameras (Esc stops and goes back). **⏺ Record** does the same and saves the picture as WebM (MediaRecorder
on the canvas at 30 fps, no sound; `cinema/director.js`) when it ends or on Esc. (The assistant's `record`
tool uses the fixed-clock WebCodecs recorder instead: `cinema/recorder.js`, `cinema/webmWriter.js`; see
[the assistant](assistant.md).) A movie saved in the first format, a shot list, opens as a sequence *Main*
with its shots one after the other.

**The picture's effects** are post-processing (`render/cinePost.js`, three.js `EffectComposer`): the frame
as the view drew it (any path: plain, ambient occlusion, volumetric smoke, the flames over it) through a
depth-of-field gather blur (on a depth pre-pass, or the view's own depth), `UnrealBloomPass` (its bright
pass replaced: only near-white gives, by how far over `CINE_BLOOM.threshold` it is, squared, so a misty sky
or a lit ceiling does not spread into white ovals), motion blur, the [film look's](#film-looks) style
passes, and a final shader for exposure, white balance, grade, streaks, distortion, aberration, vignette,
grain and the bars. None of it runs unless a camera is looked through, a movie plays, or Play's Graphics
asks for a look. The sums (field of view, circle of confusion, exposure, white balance, grades, motion
blur weight, easing, keyframes, moves, paths, aiming and framing, the timeline) are pure modules in
`src/cinema/` (`test/cinema.test.js`, `test/cinemaAim.test.js`, `test/cinemaPath.test.js`,
`test/cinemaTimeline.test.js`).

## Films scripted as data: the script track and the film pane

A film's script is data in its scene file, beside the camera clips: a **script track** of beats (parts
of the film, each with a length) whose **cues** come at a time or on an event or condition and do
**actions**. The same format is a place's movie script (`movie.sequences[i].script`, played with the
sequence's clips by ▶ Play movie) and a whole film of places (`scene.film`: the intro, the office raid,
the spell hall). `src/cinema/filmScript.js` has the format and the sums, without three.js:

```json
"script": { "beats": [ { "id": "open", "title": "The opening", "dur": 12, "fadeIn": 1, "look": { "grade": "Black & white" },
  "cues": [ { "at": 1, "do": [ { "act": "caption", "text": "Dawn" } ] },
            { "at": { "event": "explosion", "match": { "name": "charge" } }, "do": [ { "act": "say", "who": "Bob", "name": "Bob", "text": "Down!" } ] },
            { "at": { "after": "boom", "wait": 0.5 }, "do": [ { "act": "run", "who": "Bob", "to": [[4, 0, 2]] }, { "act": "flag", "name": "ran" } ] } ] } ] }
```

- **Beat fields**: `id`, `title`, `dur`, `fadeIn`, `fadeOut`, `black`, `look`, `weather` (its weather as it
  starts), `until` (a condition that ends it early, e.g. some seconds after a mark), `holdPlace: true`
  (below), its `cues` and, in a film of places, its `shots`. A beat's setup must stand on its own: a jump
  (`&beat=`) or Esc lands there without the beats before.
- **When** (a cue's `at`): seconds into its beat; `{ after: '<mark>', wait }` (a mark set by
  `{ act: 'mark' }`, the beats' own `beat:<id>`, a film's event marks); `{ event, match, count }` (the
  world's events since the beat began — the Story's events: an agent down, an explosion, a door opened, a
  vehicle boarded…); `{ flag, is }`; `{ arrived: '<who>' }`; `{ vessel, is: aground | wrecked | sunk |
  boarded }`; `{ all | any | not }`; `{ hook }` (a film's code, for a film of one's own).
- **Actions**: `say` (a line in the dialogue box; text null clears it), `feel` (WP-EMOKEYS: `{ act: 'feel', who,
  emotion, amount, for, side }`: his face shows the emotion over his state's for `for` s, eased in and out:
  [emotions keyed](../people/hair-and-faces.md#emotions-keyed-over-time-wp-emokeys). The man stays with his AI. It is
  timed on his world's clock, or on the preview's own clock while the playhead previews it, and taken off when the
  preview lets him go. The film pane's form has its fields. The script lane has no per-character tracks, so a feel is
  keyed as a cue's action at its time, as a line is), `caption`, `walk` / `run` (along
  points), `put` (stand at, an animation, facing; put to sit, `deskSit` or `sitChair`, on the free chair within
  `SIT_REACH` 1 m of the spot, facing its way, up off it when he is walked on), `board` / `leave` a vehicle (by its film name, its name
  or `car 1`), `fire` (real rounds at a point or a man), `play` (a clip for a while), `spawn` / `remove`
  (the 📦 Objects library, as the Story's actions), `effect` (explosion, fire, spell; kind `lightning` with
  `near`, `off`), `weather` (any weather field), `time` (time of day), `sound` / `music`
  (`audio/cues.js` `CUE_SOUNDS` through the soundtrack's sink), `wait` (until a condition, then actions),
  `later` (after s), `flag`, `mark`, `hook` (a film's code by name). The generic world actions
  (`cinema/worldActions.js`, `cinema/vesselActions.js`): `pose` (a cast member's animation), `kill`,
  `strike` (a blow at a man: `move`, `power`, `damage`), `vessel` (a ship placed aboard or beside another
  with `heading`, `speed`; sailed; `cruise`: on a course, as a scene's frigate cruises; her crew drilled; a captain's
  order, a broadside, stand down), `damage` (refit, batter, dismast, lean), `creature` (the kraken raised at a
  vessel; `hold`: the scene's own kraken, its prop's, held for the film, its plan left to it; `attack`: that one
  up from the deep and after a vessel, on a `side`: FEAT-311), `rig` (a car's or ship's rig
  control set, a signal sent), `adopt` (`named`: the cast taken by their names, `loose` left to the zones of
  magic, `side`), `restore` (the place put back as it was the first time a film did this: its weather, voxels,
  bodies, men and zones, `cinema/hallReset.js`), `cast` (a spell of `ai/magic.js` at a Spot with `r`, or
  `self`, `dir`, `to`, `power`), `grab` (a `person` or a piece of `furniture` taken hold of by telekinesis),
  `fling` (what he holds thrown at a Spot), `toss` (pieces of furniture thrown up), `shoot` (a round with no
  shooter) and `throwStone` (FEAT-244: the spell hall's, any film's; each with an optional `mark`). `put`
  takes a `yaw`. Action kinds are registered with
  `registerFilmActions` (`cinema/filmScript.js`).
- **Spots** (a point as data wherever a walk, a put, a shot's `pos` / `look` / `at` take one): `[x, y, z]`
  in the place; `{ spot: 'aboard', vessel, at }` (a ship's frame: x forward, y up from her waterline, z to
  port); `{ spot: 'near', of }` (a cast member, a named point, a vehicle); `{ spot: 'car', of }`;
  `{ spot: 'between', of: [a, b] }`; `{ spot: 'floor', x, z, from, up }` (the lowest ground in a small cross
  round x, z, water too, looked for down from `from`); `{ spot: 'furniture', of: kind }`; `{ spot: 'middle',
  of: [cast ids] }`; `{ spot: 'cast', of, live }`; with `set` (fixes some axes), `add` (an offset) and `or` (the
  fallback when the subject is gone).
- **Shots** (a film of places: `{ at, cam, …, lens }`): `'static'` (`pos`, `look`; `fix: true` stands it
  where `pos` is when the shot starts); `'ship'` (`pos` and `look` in a ship's frame: ours, or
  `on: 'pirates'`); `'move'` (`from` → `to` over `dur`; `lookTo` turns the look as well); the cinema rig's
  `'follow'`, `'track'`, `'orbit'` round a `subject` (`'ours'`, `'pirates'`, `'kraken'`, `'player'`…) with
  `radius`, `height`, `side`, `speed`, `lag`; a security camera `{ cctv: 'Car park' }` (black and white,
  grain, barrel lens). `lens` takes the film camera's params (`focal`, `fstop`, `shake`, `grade`…).
- **`holdPlace: true`** holds the place's heat and air while the film plays there (`sim.thermoHold`,
  `src/sim/simulation.js`; the ships, the sea and the creatures still step); the hand-over lets them go.
  While held nothing is put into the air (a wreck's steam, a car's exhaust: only its look steps).
- **The player**: one step for all (`filmScript.js` `stepBeat`: each cue once when due, the beat's own
  step, the timers, the waits). A place's sequence script plays through `cinema/scriptPlayer.js`
  `ScriptPlayer` on the running world while `cinema/director.js` `playMovie` cuts the clips: the agents an
  action names are taken by name (or id) and held from their AI (`actTask: 'film'`) till the end, walked
  straight along their points; lines and captions go to the cinema bar. A Rig clip keyed with objects (a crate
  picked up, carried, put down) is `{ act: 'benchPlay', who, object, anim?, walk? }` (walk: he walks there first, as
  a task of his; [the Rig](rig.md#objects-with-it-a-man-picking-up-a-crate)).

**Films of places** (several places, a ship carried between them) all go one path:
`cinema/films.js` `filmOf(scene)` picks the film's kind (`filmKindOf`, cinema/filmKinds.js: `intro`, `office`, `spellHall`, `kraken`,
by `film.hooks` or the kind's own data on the scene; the one check, which the scene files' reader, files/sceneFile.js
`hasMovie` and `defaultStart`, and the assistant's film player read too: FEAT-205), its script (`hydrateFilm` of the scene's `film`) and its end title
and skip button's label (the film's `endTitle` and `skipLabel`, data, any film; else the kind's: FEAT-241 moved the intro's into its
file). `film.hooks` is only the kind's name now: the intro, the office raid and the spell hall name no hook, every
action of theirs one of the engine's generic ones (cinema/worldActions.js, vesselActions.js; test/filmActions.test.js);
`cinema/filmDirector.js` `FilmDirector` plays it (one director for all; what differs is `film.director`
data: seed, substep, build); `cinema/filmPlayer.js` `FilmPlayer` is the browser glue (the running place,
the others built as the film gets to them, the picture from `director.js` `playScript`, the dialogue box,
the captions, the sound `audio/introSound.js`, Esc / skip, and the hand-over to the walk-through);
`cinema/filmStage.js` `makeFilmStage` / `runFilm` and `cinema/filmRuns.js` (`runIntro`, `runOffice`,
`runSpellHall`, `runKraken`) play them headless in node. main.js plays the scene's own `film` when it has one (an
edited and saved scene plays its edit), else the shipped file's. `node scripts/scenes.mjs export` keeps a
file's `film` as the file has it; `check` compares the rest. The spell hall's film is its scene file's too
(FEAT-244: one beat per node of the skill tree's Magic branch, in the tree's order; a spell added to the tree
gets its beat there, `test/spellHall.test.js` says when one is missing). `test/filmGolden.test.js` holds the
three films to recordings made from the code they were before they became data.

**Jumps and holds** (stills, the console): `fire.intro.jump('kraken', 20)` starts at a beat, that many
seconds in (or at a shot's key: `fire.intro.jump('roof', 'breaker')`); `fire.intro.playTo('swing')` plays
on to it; `{ still: true }` holds till `fire.intro.resume()`. The player holds the film and the world after
a jump and on a change of place till the scene is in (`cinema/filmHold.js`: at most 25 s on a move, 120 s
on a jump, 40 s at the start; longer while figures are still sculpting).

**The film pane** (`src/editor/filmPane.js`; **🎬 Movie › 🗂 Film pane**): on the left, a tree like the
showcase's and the help's pane (search and marks: `src/ui/navPane.js` `searchWords`, `markWords`), in four
folding sections (remembered in this browser): the **sequences** and their clips; the **cameras** (👁 look
through, ✎ draw its path in the view, ◆ a key at the playhead from the view); the **script** of the shown
sequence (beats, cues, actions); and in a film's scene **the film** (beats, cues, shots). A click moves the
playhead there (a clip: looked through; a cue: its time; a beat: its start; a film's beat or shot: the film
played from there, `fire.intro.jump`). Drag an entry onto another of its list to reorder (clips: laid end to
end in the new order from where the first began). Below the tree, the **form** of what was picked: a
beat's title, id, length, fades, look; a cue's *when* (a time, after a mark, an event, a flag, someone
there) and its actions, each a kind and its fields (points as `x, y, z; …`), moved, deleted, added. With
nothing picked: the sequence's look. **＋ Shot from view** makes a camera where the view is (Move:
keyframes, its key there) and a clip of it at the playhead; **＋ Beat**, **＋ Cue** (at the playhead).

**The script lane** (`editor/cinemaPanel.js` `scriptLane`): under the clips, the beats as bands and their
cues as diamonds (◆ at their time; ⚡ at their beat's start for a cue on an event or condition). Drag a ◆ to
move it in time, into another beat too (`filmScript.js` `moveCue`); a click opens its form in the pane.

## Film looks

A film, a sequence, a clip or a film's beat has a **look** (`cinema/filmLook.js`): params laid over its
camera's (`public/library/models/camera.json`), chosen by name from the dropdowns (the film pane's sequence and beat forms,
each clip row of the 🎬 Movie panel; grouped as grades and film stocks, photographic, drawn, technique,
lens) or written in the scene file (`look: 'Manga'`, `look: { style: 'manga', impact: 1, title: 'Chapter 1' }`).
The clip's is over the sequence's, the sequence's over the film's; in a film of places a beat's look and a
shot's lens are over the film's. Choosing a look by name removes what the old name set and keeps what was
set by hand (`chooseLook`). At a cut the new look comes with the picture (a dissolve blends both). The
names and params: `cinema/filmStyles.js` `LOOKS`; the passes: `render/filmStylePass.js`, run by
`render/cinePost.js` after the camera's own grade.

- **Grades and film stocks** (`cinema/look.js` `GRADES`, in the final pass): the camera's grades and
  Kodachrome, Technicolor two-strip, sepia, cyanotype, infrared, noir (crushed blacks), red kept (one hue
  in black and white), cross-processed — a channel mixer (`mixer`), a duotone (`duo`) and a kept hue
  (`keep`) beside lift / gamma / gain.
- **Photographic** (a style pass each): old film (gate weave, flicker, scratches, dust), silent film,
  film noir, VHS (colour smeared sideways and late, line jitter, scan lines, the tracking band, the head
  switch), CCTV (few lines, green-grey, a rolling bar), heat haze (shimmer growing with depth).
- **Drawn styles** (a style pass each): ink outlines from depth steps, normal creases (rebuilt from depth)
  and colour edges; manga (white, screentone dots, solid black; speed lines from the camera's motion; an
  impact frame: `impact: 1` black on white, `-1` white on black); anime (cel bands keeping the hue, a soft
  sky); comic book (flat colour, halftone dots at the printer's angles, heavy lines, the panel's gutter);
  pencil sketch (two layers of hatching); charcoal (toned paper, rubbed along the grain); ink and wash
  (sumi-e); watercolour (bleeding colour, wet edges, granulation, paper); oil paint (Kuwahara filter,
  canvas, relief); pixel art (180 lines, five levels a channel, ordered dithering, dark outlines);
  blueprint; toon. The cel shading is a post pass: every material gets it at once.
- **Techniques**: letterbox and aspect (`letterbox`); tilt-shift; a **freeze frame** (`freeze: true`: the
  shot's first picture held, the rest of the chain skipped); **slow motion and speed ramps**
  (`worldSpeed: 0.25` or `[from, to]` over the clip); a **dolly zoom** (`dollyZoom: 1`: the focal length
  follows the distance to what the camera looks at); a **rack focus** (`rack: [from m, to m, over s, after
  s]`, even in reciprocal distance as a focus ring turns); **wipes and irises** (a clip's transition:
  `wipe`, `iris`); a **split screen** and a **picture in picture** (`split` / `pip`: another camera's name,
  or '' for the first other one, drawn plainly into a target at the tier's resolution); **titles and
  subtitles** (`title`, `subtitle`).
- **The lens**: **lens flare** (`flare` 0..1, `flareKind` spherical or anamorphic — the anamorphic lens's
  default) from the sun and the light rig's lit lights (`render/lightRig.js` slots), brightest first
  (`flareLights`: a lamp by intensity over distance squared, the sun by its height). Each is tested by a
  tiny occlusion pass (16 taps into an 8×1 target: the depth there farther than the light, and for the sun
  the sky bright, so clouds and walls hide it; on low tiers by brightness alone), then drawn as glow, a
  six-blade starburst or the long blue streak, ghosts along the line through the middle (`GHOSTS`) and a
  halo. **Motion blur by the shutter**: on high and ultra each pixel is smeared along the way the camera
  moved it (`VelocityBlurPass`, length `shutter / 360 / fps` over the frame time; what moves with the
  camera stays sharp); on medium and low the frames before (history); `motionBlur` on the camera or look
  chooses. **Depth of field by the aperture**: the camera's gather, samples by tier.

**In Play** the game menu's Graphics has a **look** (the photographic, drawn and lens ones, not the
techniques), **lens flare**, **motion blur** and **depth of field** (focused on what is in the middle of the
view): `ui/settings.js` `graphics.look / flare / motionBlur / dof`, drawn over your view after the frame
(`Director.renderPlay`, `render/view.js`) with a neutral camera under the look.

**Cost per tier** (`render/quality.js` `TIER_SECTIONS.filmLooks` = `FILM_LOOK_TIERS`; tiers ultra, high,
medium, low, lowest): the style passes on every tier; the depth pre-pass for outlines, haze and the sky
from medium up (below, outlines from colour only; on ultra and high the view's ambient occlusion depth is
reused, so no pre-pass); blur samples × 1.5, 1, 0.75, 0.5, 0.35 (watercolour, oil, tilt-shift, VHS); depth
of field 64, 48, 32, 16, 0 samples; motion blur velocity (16 samples), velocity (10), history, history,
off; flare from 8, 6, 4, 2, 1 lights with 8, 7, 5, 4, 3 ghosts, depth-occluded from medium up; split
screen at 0.75, 0.5, 0.5, 0.35 of the screen, none on lowest. Measured (ms, the post's own time a frame,
GPU-synced; headless Chrome on the laptop's GPU, 1280×720 at each tier's resolution; the suvTrack movie):

| tier (picture) | the depth | a style pass | lens flare (lights) | velocity blur | history blur | depth of field | split / picture in picture | the whole camera post a frame: neutral · manga · oil paint · lens flare · long shutter |
|---|---|---|---|---|---|---|---|---|
| ultra (1280×720) | the view's own: 0; else a pre-pass 9.2 | 0.04–0.19 | 0.26 (8) | 0.13 | 0.64 | 0.24 (64) | 78 | 23.8 · 21.0 · 28.3 · 23.2 · 25.1 |
| high (1280×720) | the view's own: 0; else 10.3 | 0.05–0.24 | 0.26 (6) | 0.11 | 0.14 | 0.15 (48) | 47 | 22.4 · 19.7 · 25.1 · 23.3 · 22.4 |
| medium (960×540) | a pre-pass 6.8 | 0.08–0.24 | 0.31 (4) | 0.13 | 0.46 | 0.15 (32) | 29 | 19.1 · 17.5 · 20.2 · 20.2 · 24.4 |
| low (640×360) | a pre-pass 5.9 (the depth of field's only) | 0.04–0.14 | 0.25 (2) | 0.09 | 0.13 | 0.11 (16) | 19 | 14.4 · 11.6 · 16.0 · 13.3 · 15.2 |
| lowest (448×251) | none (unless a look asks the velocity blur: 6.7) | 0.06–0.30 | 0.19 (1) | — | 0.16 | off | off | 4.6 · 3.3 · 4.8 · 3.7 · 9.6 |

(A pass alone: 8 draws between two pixel reads; the whole post: the median of the frames in 1.5 s of the
running movie. The passes over the frame are near the timer's floor; what costs is drawing the scene again:
the depth pre-pass and the split screen's other camera. The camera's chain itself — depth of field, bloom
mips, grade — is most of the whole; a drawn style without bloom (manga) is cheaper than the neutral look.)

## The intro movie

`?scenario=intro` (or **🎬 Movie › ▶ Play intro**, or the showcase card) plays the game's opening as a film;
**Esc** or **Skip intro ▸▸** skips it to the beach and the start of the game. `&beat=` starts at a beat
(`dock`, `departure`, `night`, `pirates`, `kraken`, `wreck`, `morning`; its own setup), `&beatAt=20` that many
seconds into it. Its script is the `film` of `public/examples/scenes/intro/intro.scene.json`, played by the
[one film path](#films-scripted-as-data-the-script-track-and-the-film-pane). Its world is the Fantasy world
with one place more, **Wreck Point** (place `wreck`): a small rocky islet out at sea south-west of the isle
(`tools/authoring/lands/wreckCoast.js`), its south shore a beach and a rock headland, a reef of rock stacks across its bay
with a ledge 1.5 m under the sea. The British cruiser is left out of the frigate's place. Seven beats:

| beat | place | what happens |
|---|---|---|
| `dock` | the frigate at the quay | 18:24, the low sun behind her (the beat's own look: a stop brighter, 7400 K). A crane down across the quay. The colossus place's stand-in slab is hidden. You (a townsman of 1781, outfit `gentleman`: `operator/rig.js`) walk down from the road's gate; the captain stands at the brow's foot (the shipyard's figure, `src/world/transport/sea/shipyard.js`); seven lines in the dialogue box. You and four passengers go aboard (the yard's spots) and aft; the crew loose the sails (`crew.order('setAll')`) |
| `departure` | the same | A cut: off the quay at her anchorage, topsails drawing, a Pilot takes her out. Shots: a crane up from the quay, a chase astern, an orbit, her quarterdeck with you at the rail |
| `night` | Wreck Point, 2.3 km out | A time-lapse: the clock runs 21:12–23:30, the wind comes round into the south and rises 10 → 21 m/s, rain and lightning set in (world events `lightning`, drawn by `render/view.js`) |
| `pirates` | the same | A sail to windward at 1.9 km (telephoto from our quarterdeck). After a cut she is on our weather beam at 240 m, both captains `engage`, four broadsides (each gun readied, laid and fired down her side). After another cut she lies alongside, `board`, the grapnels go over |
| `kraken` | the same | The kraken raised 150 m beyond the pirate, attacking her from the surface. At `surfaced` the grapnels are cut, every fight stands down, our captain says "Cut the lines!" and flees. It seizes her, snaps her masts and drags her under. The film's kraken does not flinch from shot |
| `wreck` | Wreck Point, the reef | Before dawn, battered (hull 0.42, mizzen gone, sails torn, 140 m³ of water), put 105 m off the reef and ordered to `wreck`. Her keel strikes the ledge (`src/ai/commanders/naval.js` stepGrounding: the blow, the breach, men thrown down); fore and main masts go by the board, she lies over to port, black. Wide from off the reef's east end; rain round the camera (`render/rain.js`), streaks as long as a 1/50 s exposure |
| `morning` | the beach | 07:24 next day, clear. Fade in on you lying on the sand 10 m up from the waterline; the wreck on the reef dismasted, half full, over to port, among the crags (`tools/authoring/lands/wreckCoast.js`). Other places' stand-ins hidden; the isle shows as its green hill. You sit up, stand, look at the wreck: "Wreck Point. The game begins." You are handed the walk-through where you stand (in your own clothes: the place's `walkKit: 'civilian'`) |

Our ship goes with the film from place to place (`vehicles/ship/frigateWorld.js` `carryFrigate`, called by the
director at the night's cut). The passengers are world agents the AI leaves alone (`actTask: 'intro'`),
walked along spots in the place's or the ship's frame. Orders come at set times, so the film is the same
each time (headless, `Math.random` is seeded). Its sound (`audio/introSound.js`) is synthesised: each
beat's ambience (beds crossfaded at the cuts, one-shots), the world's guns, the kraken, the lightning, and
a voice's babble under each line. What it plays is the film's data (cinema/films.js `filmSound`; a scene saved
without it takes its kind's file's): `film.sound.ambience` each beat's beds and one-shots (WP-PAGESCENES), and
`film.sound.events` what an event of the filmed world sounds as (WP-PAGESCENES2): its type → a one-shot's kind, or
`{ by, sounds, else? }` to pick one by a field of the event (the intro's and the kraken's: `cannon` a gun,
`lightning` and an explosion named lightning near thunder, `roundShot` a crack, the kraken by its `kind`; the
office raid's and the spell hall's: `shot`, `explosion` and `breach`, `glass` and `windowGo`).

**Cost** (node, 0.2 s steps, the camera far off so no cloth; ms a step, all in): the docks 30–34 (with the
British cruiser the place alone is ~44–51: [the docks](../world/fantasy-world.md#the-docks-and-the-shipyard)),
departure 24, night 5–8, pirates 8–9, kraken 7–11, wreck 5–10, morning 5–11. Wreck Point's own step is 29 ms
with its heat and air running (100 × 20 × 84 m at 0.5 m, ground a 1.5 m shell), ~4 ms held. The whole film
(about 5½ minutes) runs in ~25 s in node. In the browser a ship's cloth sails near the camera add ~10 ms;
the pirate's sails are always flat panels (`F.clothOff`), so only our ship's are cloth.

## The kraken's film

`?scenario=kraken` plays it (FEAT-311; **Esc** skips to its end); in Edit world its beats, keys and cameras are in
**🎬 Movie › 🗂 Film pane** ("The film · the kraken"), shown and edited as any film's. It is the kraken scene's file's
`film` (`hooks: 'kraken'`, no code of its own): the place is the scene's, the frigate and the kraken its objects, the
simulation does what they do (src/sim/kraken.js, ai/commanders/naval.js, sim/shipWreck.js); the film says when and
shows it. Five beats, each ended by a mark of the world's events (`film.marks`: `kraken:{kind}`, `flees`, `abandon`):

| Beat | Its keys | Its cameras | Ends |
| --- | --- | --- | --- |
| cruise · A frigate in a fresh breeze | her course (`vessel` `cruise: 90`); the kraken held (`creature` `hold`); at 1.8 s **the kraken rises** (`creature` `attack: 'ours'`, `side: 'port'`); a caption | following her; under her lee; from her deck to the sea where it comes | it surfaces |
| rises · It rises | the captain's "bear away" when she flees | standing off her, on it; from her deck | it has her |
| arms · Its arms round her | | off her far side; up her masts from the deck; the whole of it | her crew abandon her |
| crew · Abandon ship | the captain's order | off her quarter, low; following as the boat pulls clear | dragged under |
| under · Dragged under | | standing off | it has gone down |

Each beat after the first sends it after her again (`attack`: nothing when it is already), so a beat played from the
pane stands on its own. Its end hands over without a walk (`handOver` `walk: false`): the place as it is, the camera
the orbit's again; skipped before it rose, it is sent after her then. Played headless (`runKraken`) it rises,
seizes her, takes her masts, her crew abandon her and she is dragged under within 0.2 s of the scene played without
the film (test/krakenFilm.test.js: the prop's 2 s delay is the film's 1.8 s, the world one step ahead of the film).
The scene's kraken keeps its own plan (`params` `delay`, `side`, `range`) for the scene played without the film
(test/kraken.test.js) and for `krakenStorm`, which has no film.

**Films in the scenes** (FEAT-311's check, 2026-12-24): as data, the intro, the office raid, the spell hall and the
kraken (`film`), and the camera movies of `armourRange`, `battleFormations`, `rescueTeam` and `suvTrack` (`movie`
sequences of camera clips). None is coded any more; `krakenStorm` and `seaBattle` have no film (the simulation and
the "follow the battle" camera, render/followShips.js).

## The office raid

`?scenario=officeMovie`, or **🎬 Movie › ▶ Play the office raid**; **Esc** skips to the end (you walk from
the lab). About 4 min 45 s in seven beats: the motorway (a van with soldiers in rain at dusk, wipers going,
spray off the wheels), the arrival at the office, the call for the helicopter, the roof (a team fast-ropes
on, goes over the edge and in through the windows: one breaker, one swing), upstairs (a gunfight and
hand-to-hand), the car park (the cameras' power cut, a laser-marked gunner, C4 on the lab's steel door) and
the lab (a man thrown over a desk, glassware and screens broken, gas through the ceiling vents: masks on or
choking, a flare for help). Its sound: the rain and its world's events (`cinema/films.js` `OFFICE_FILM`).

- **The world** (`public/examples/scenes/officeMovie/`): two places. The motorway (400 × 40 m, 0.5 m
  voxels: dual carriageway, median, sodium lantern masts, a gantry, oncoming cars) and the office
  (56 × 48 m, 0.25 m: `models/officeBlock.js`, a two-storey block with a lab wing, a security room, a server
  room, 37 tempered windows, six cameras and two cabinets, nine guards). The lab's things are furniture
  bodies (`files/furniturePieces.js`: flasks, beakers, reagent bottles that spill, monitors that crack,
  benches, a chemicals shelf). Finishes are drawn over its voxels (`render/officeDress.js`: facade panels,
  reveals, the roof's membrane and plant room, plaster, ceilings with light panels on the power, floors,
  door frames).
- **The direction** (the scene file's `film`): the cast are the world's own soldiers and guards taken into
  the film; the systems do what they do (the driver, the pilot and the fast-rope, the rappel, the C4, the
  masks, the gas in the air grid); the script orders the rounds, blows and throws, the glass, the power cut,
  the laser mark, the flare, the blocked way. Security-camera shots are black and white with grain and a
  barrel lens.
- Headless: `cinema/filmRuns.js` `runOffice` (`test/officeMovie.test.js`, `test/officeJump.test.js`).
- **Its faults fixed in the engine** (WP-FILM2, FEAT-242; `test/officeFaults.test.js`): the van's driver in its
  cab (sim/carShape.js `cabSeat`) and the squad out by its doors (sim/occupants.js `exitSequence`); the door gun
  kept in while the door is shut; the fast ropes paid out before anyone goes down them; a loaded rappel rope taut
  and over the window's head; a down man bleeding from his body; the laser a dot but in smoke; the breach's door
  in bits (sim/shatter.js); the men giving way to each other, rifles lowered by a wall (ai/giveWay.js); the thrown
  man flat on his back; the monitors guard on his chair; a ragdoll built in the floor lifted out of it.

**The laser's look** (FEAT-268 (8); render/soldierFx.js, its numbers src/files/rules/laserGlow.json): never a hard
line, in any weather. Where the air holds something (smoke, dust, fog, rain, haze) the beam is a soft glow, fading
to nothing at its edges, its strength by the air's particles (`beamScatter(fog, smoke, rain, dust)`), drifting
through the light like dust in a sunbeam (`beamMotes`); in clear air only the dot, which always shows.

## Drawn tracks: patrols, rounds, routes, a film of a route

With an object selected that moves by a drawn track, its folder in the properties draws it in the view
(`editor/patrolPanel.js`; ✎ Draw path / area; click the ground; drag the points; Del deletes the picked one):

- a squad, a guard post, a camp patrol: its **patrol** path (pause, look, stance, pace per waypoint;
  **hold till** an hour by the sky's clock, −1 for none; a **halt**: the others in a ring round the leader,
  facing out: `ai/patrol.js`, *River patrols* in
  [people-and-ai.md](../people/squad-tactics.md#river-patrols-day-trips-a-patrol-dog-a-boat-on-patrol)) and area;
- a **dragon**: its round (at each stop: rest, climb, sniff, fly and land, fight) and the area it roams
  (it circles that and lands inside it);
- a **vehicle** (car, jeep, the SUV, the tank, the rocket truck): its **route**, the speed to each waypoint,
  drift through it, or straight at it whatever is in the way; a driver is put in and in Play it drives
  round. **🎬 Film this route** (`cinema/routeFilm.js`): a tracking camera following it (behind and above,
  easing round bends), cut-away cameras by the route (outside the bends where it drifts, and every few
  waypoints) whose picture it is while the vehicle passes, and a sequence of two laps on the movie. The test
  track's SUV and the armour range's second tank come filmed;
- a **boat** (rowing boat, motor boat, canoe, sailing dinghy): its route the same way (`lap`), or its patrol
  (`sim/boatPatrol.js`): its helmsman takes it round and back to its berth.

◇ Patrols shows every one of them in the view (in Play: as the world has them).

## The fly-through of a city (FEAT-478)

A camera flight through a made city that shows its crowd life, made from the city's files and kept as **scene data**: a
film camera **Fly-through** (move *keys*) in the city's place and a sequence **Fly-through** of that place's 🎬 Movie
(one clip, its places captioned on the script track). In Edit world it is a camera like any other (its keys, its
path drawn, 👁 Look through, ▶ Preview); **🎬 Movie › Fly-through › ▶ Play movie** plays it with the world running, its
people walking, sitting and jogging, its cars and buses on their routes; ⏺ Record films it. The LOD ladder follows
the camera (the view's camera is the film camera while it plays), so the people it passes close come up in detail
by their rungs; there is no switch for it.

**The flight** (`src/cinema/flyThrough.js`; its numbers `src/files/rules/flyThrough.json`):

- in from outside the city high over its roofs (`heights.openOverRoofs` over the tallest), along the street that comes
  into its central square from the side away from the first park;
- down that street to street level (`heights.street`, over the buses and under the lamps), a descent along a straight
  run of streets (`route.descent` m), to the **square** (the junction nearest the centre's blocks), looking at the
  centre's shops;
- along the streets to the **parks** (the city layout's `parks[k].plan`, the largest first, at most `route.parksMost`;
  `city.parkPlans` at run time are the same plans in the world's frame): in at the gate nearest, round
  `route.parkLoopShare` of the park's walking round (its `loops.stroll`, else the jogging track) low over the walks
  (`heights.park`), looking every `look.parkEvery` m at the nearest of its places ahead (the playground, the pitch, the
  court, the pond or lake, the square, its middle) and out at another gate;
- places farther apart by the streets than `route.hopOver` flown between high over the roofs (a climb and a descent
  along straight streets);
- a city without parks goes through its streets to the corner farthest from the square;
- at the end it climbs a straight street and rises looking back over the city, or, when a harbour place of the same
  group lies within `route.harbourWithin` (the Port city's), flies out past the harbour looking at it.

Below the roofs it keeps to the streets' middles and the parks' walks; each turn gets **guards** `route.turnGuard` m
either side so the curve stays inside the junction (a way turning back rounds in the junction). The curve through its
points is `cinema/path.js`'s centripetal spline by arc length, timed by a speed for each height (`speeds`: high, street,
park; smoothed over `speeds.smoothSec`, eased in from still and out to still over `speeds.rampSec`), written as a key
every `keys.every` s (linear between them: the speed is in their times), with the focal length by height (`lens`).
Where it looks is eased by direction and distance over `look.smoothSec` (never nearer than half `look.spotMin`), so it
never snaps from one thing to the next.

**Making it** (`tools/authoring/makeFlyThrough.mjs`): `node tools/authoring/makeFlyThrough.mjs parkCity portCity` (an
example by its id, or any scene file's path; `--zone <place>`, `--dry`) gives each city place of the scene its flight
(the camera and the sequence of the same name replaced, the place's other cameras and sequences kept; a place without a
movie gets one, the flight its active sequence). `tools/authoring/makeCity.mjs parkcity` and `scene` make it again
with the city. A **town of a region scene** (no city layout: FEAT-474's islands) flies its terrain's road routes over its
houses (`town` in the rules: a house's height and footprint), its parks from `zone.geo.parks` (islandsFromPlace keeps
the plans there), its harbour where its boats and piers are, its heights over the terrain. The place-to-towns script
(scripts/islandsFromPlace.mjs) and the final scene script (scripts/movieScene.mjs) end with it: put into their scene's
start place, filmed in the page (`flyThrough.film`: frames from its keys) or drawn over their map without a browser,
and played live while its frame rate is measured ([the frame rate of a run](../world/movie-scene.md#the-frame-rate-of-a-run-feat-477)).

**In the scenes**: the Park city (`?scenario=parkCity`, its place *city*: about 4 minutes, over the roofs, the square,
the large, the medium and the small park) and the Port city (its places *city*, ending out past the harbour, and
*city2*). test/flyThrough.test.js holds it to its files: high it is `clear.roof` m over every roof it passes, low
`clear.street` m from every building, it passes low through each park, its speed, acceleration and the turn of its look
stay gentle, the camera plays its keys where the flight is, and the two scenes carry the tool's output as it is now.

## Files

- Cameras and the movie: `public/library/models/camera.json`, `src/cinema/` (`lens.js`, `look.js`, `aim.js`, `rig.js`,
  `path.js`, `keyframes.js`, `followCam.js`, `timeline.js`, `sequence.js`, `cameraGizmo.js`, `director.js`),
  `src/editor/cinemaPanel.js`, `src/render/cinePost.js`.
- Scripts and films: `src/cinema/filmScript.js`, `worldActions.js`, `vesselActions.js`, `hallReset.js`, `scriptPlayer.js`, `films.js`, `filmDirector.js`,
  `filmPlayer.js`, `filmHold.js`, `filmStage.js`, `filmRuns.js`; `src/editor/filmPane.js`; `src/audio/introSound.js`.
- Looks: `src/cinema/filmLook.js`, `src/cinema/filmStyles.js`, `src/render/filmStylePass.js`,
  `src/render/quality.js` (`FILM_LOOK_TIERS`).
- Recording: `src/cinema/director.js` (⏺ Record), `src/cinema/recorder.js`, `src/cinema/webmWriter.js`.
- Data: `public/examples/scenes/intro/intro.scene.json`, `public/examples/scenes/officeMovie/officeMovie.scene.json`
  (their `film`); a place's `movie` in any scene file.
- Worlds of the films: `tools/authoring/lands/wreckCoast.js`, `officeBlock.js`, `furniturePieces.js`,
  `src/render/officeDress.js`, `src/vehicles/ship/frigateWorld.js`, `shipyard.js`, `tactics.js`.
- Tracks: `src/editor/patrolPanel.js`, `src/ai/patrol.js`, `src/sim/boatPatrol.js`, `src/cinema/routeFilm.js`.
- The fly-through of a city: `src/cinema/flyThrough.js`, `src/files/rules/flyThrough.json`,
  `tools/authoring/makeFlyThrough.mjs`, `scripts/flyThroughShots.mjs` (the movie scripts' end); `test/flyThrough.test.js`.
- Tests: `test/cinema*.test.js`, `test/filmScript.test.js` (both films from their files against recorded runs,
  `test/fixtures/filmScriptRef.json`), `test/filmGolden.test.js` (all 14 beats held to recordings),
  `test/filmActions.test.js`, `test/filmLooks.test.js`, `test/filmLight.test.js`, `test/introMovie.test.js`,
  `test/introShots.test.js`, `test/officeMovie.test.js`, `test/officeJump.test.js`, `test/officeLook.test.js`,
  `test/spellHall.test.js`; stills scripts `test/introFrame.mjs`, `test/officeFrame.mjs`.

## Limits

- **Movie**: one track of clips (no clips on top of each other; a split screen or picture in picture is a
  look's technique, drawn plainly: no post, no volumetrics); a dissolve fades from a still of the last
  picture, not two cameras rendered at once, and needs touching clips; a movie uses the cameras of the place
  you are in; ⏺ Record has no sound.
- **Cameras**: the fisheye is a wide perspective view bent round (up to 150°), not a true 180°; flames,
  sparks and spray take the depth of field of what is behind them; framing on the thirds ignores roll; the
  aim handle of a keyframed or following camera is its look target (its keys aim it otherwise); a camera
  inside another object turns in the world when you let go of its handle (the world rebuilt); a path on a
  moving thing follows its position and heading (not pitch or roll), and its points are edited where that
  thing stands in Edit world.
- **Looks**: the flare's lights are the rig's point and spot lights and the sun (not glowing emissive
  materials); the velocity blur is the camera's motion only (what moves in the world is smeared by the
  history: in full on medium and low, at half beside the velocity blur on high and ultra); the speed lines
  are the camera's motion, not a subject's; the cel look is a post pass, not a material switch.
- **Scripts**: the agents of a script walk straight lines between their points, through what is in the
  way (a film's cast steps round the people in its way, [ai/giveWay.js](../../../src/ai/giveWay.js): round one
  standing, behind one walking on ahead the same way, the other side when a wall or a car is on this one; at
  a 0.2 s step two men running at each other through a one-man gap still brush; one aiming where he stands
  with a wall nearer than his rifle reaches holds it lowered, `AIM_LOWERED`; not round walls or furniture);
  a ScriptPlayer does not rewind (it plays with ▶ Play movie, not under Edit world's scrubbed playhead);
  a film's beat played from the pane starts the film there (its setup), not a scrub of the running world;
  the film pane edits a film's beats and cues but not its shots (they stay in the file).
- **The intro**: seen headless in stills (the dock, the kraken, the wreck, the morning), not played through
  at speed on a GPU (the full figures; whether the smooth surfaces are meshed in time for a cut: a still
  taken too soon after a jump shows Wreck Point's rocks as voxels); its shots are framed from numbers. Its
  storm beat not captured again (its load is over the browser lock's 5 min); the black band at the horizon
  under a flash, mended by the fog's colour, not seen again. Its sound is synthesised and not yet heard; no
  recorded speech (a babble under each line, the dialogue box shows them). The cuts hide the warping off the
  quay and the closing of the range (the ships are put there). The broadsides are scripted and the captains'
  own fire comes on top. The lightning strikes nothing. Her shot holes are not drawn on a ship at sea. Wreck
  Point is a separate islet: from its beach the isle is only its distant stand-in, and nothing takes you off
  it yet. Your walk-through figure is the walk's own, not the film's townsman. A jump back keeps the dock's
  surface and props, but the trees, the crowds' figures and the frigates' drawings are not kept by place
  (`view.setWorld`'s ~1 s); the tier has stepped down to the lowest by itself mid-film. Jumping back after
  the wreck beat does not mend the ship's battering (masts lost).

## History

- Drawn tracks and the route film: [PLAN3 phase T](../../plans/history/plan3-m-az.md#phase-t--drawn-tracks-patrols-for-creatures-routes-for-vehicles-a-tracking-film); river patrols [AK](../../plans/history/plan3-m-az.md#phase-ak--river-patrols-in-the-great-forest).
- The intro movie: [BM](../../plans/history/plan3-ba-bz.md#phase-bm--the-intro-movie); its sound [BN](../../plans/history/plan3-ba-bz.md#phase-bn--ballistics-ricochets-penetration-impacts-the-seas-sounds).
- The office raid: [CG](../../plans/history/plan3-ca-cz.md#phase-cg--the-office-raid-the-second-demo-film); its look and the film light [CR](../../plans/history/plan3-ca-cz.md#phase-cr--the-office-films-look-and-the-film-light); security cameras [CC](../../plans/history/plan3-ca-cz.md#phase-cc--security-cameras-and-their-power).
- Following what is in the air: [CV](../../plans/history/plan3-ca-cz.md#phase-cv--weapons-as-things-attachments-the-sniper-first-or-third-person-a-follow-camera).
- Scripts as data, the film pane and the script lane: [DO](../../plans/history/plan3-do-dz.md#phase-do--films-scripted-in-the-editor-the-film-pane-the-script-as-data).
- Film looks, drawn styles and lens effects: [EL](../../plans/history/plan3-ea-en.md#phase-el--film-looks-drawn-styles-and-lens-effects).
- The films as files with generic actions, one director and one film path: [HE](../../plans/history/plan3-hc-hi.md#phase-he--scenes-from-their-files-scenessource) (FEAT-205; the spell hall's hooks went 2026-12-22); the spell hall [DW](../../plans/history/plan3-do-dz.md#phase-dw--the-spell-hall).
- The fixed-clock recorder: [FR](../../plans/history/plan3-fo-fz.md#phase-fr--the-mcp-test-drive-a-scene-a-person-and-a-team-built-by-an-ai-client-and-their-teaser).
