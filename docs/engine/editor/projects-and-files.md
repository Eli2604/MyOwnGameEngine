# Projects, scene files, bakes and library files

A scene is a data file, `<name>.scene.json` (`files/sceneFile.js`), in a **project**, a folder (`files/project.js`),
opened, edited, saved and played as in an engine's editor. The built-in scenes are **example projects**
(`public/examples/scenes/<id>/`). The Rig's agents, the Groups, the Objects and the Story save their items as
**library files** the same way. This page covers both, the bake, the version history and the files handed out on a
shared page. Back to the [index](../editor-and-tools.md).

## The Scene's File menu

**🌍 Scene ▾ › File**:

- **New scene**: an empty piece of ground (it opens in Edit world).
- **Open…** (Ctrl+O; also 📂 Open… in the Play panel): the **Open dialog** (`editor/openDialog.js`):
  - *Examples*: the example projects as cards (thumbnail, title, category, description), a chip per category (the
    showcase's sections, with how many; *Other examples* for the scenes without a card), a search (every word,
    anywhere in the title, description, category). A card opens its project as it starts, or ▶ Play, 🚶 Walk in,
    🎬 Movie (when it has one), ✎ Edit. (A page cannot point the system's own dialog at the files it serves, so the
    examples are browsed here.)
  - *On this computer*: **📁 Open a project folder…**: the browser's folder dialog (`showDirectoryPicker`, Chrome and
    Edge; asked for read and write: Save writes back into it), else a folder input (`webkitdirectory`: read only, Save
    goes to Save as); **📄 Open a scene file…**: a `.scene.json` alone (choose its `.bake` with it to start from that).
    A file dropped on the page opens too.
- **Save** (Ctrl+S): into the project folder it was opened from or saved as (project.json, the scene file,
  library.json, models.json, its bake: written in place through the File System Access API), or into the scene file it
  came from. An example, or a browser without that API, goes to Save as.
- **Save as…** (Ctrl+Shift+S): a new project: the folder dialog (choose or make an empty folder; its name the project's
  id), else the scene file downloaded (a project of one file: its library inside; `ui/saveFile.js`). An example saved
  as becomes a project of one's own (no `showcase`, no `uses`: the whole scene in its file, a variant's base applied).
- **Export scene file…**: the scene file alone (the save dialog, else a download).
- **Bake / Bake every place / Save bake as…**: [below](#bake).
- **Scenes · <project>** (when a project is open, FEAT-9): its scene files, the one open marked (● ; *(start)* after
  the start scene, • after one changed and not saved): click one to open it (the scene open is kept with the project,
  its changes too, till Save: switching does not lose them). **+ Add scene…** (a name asked: an empty piece of ground,
  a new scene file `<name>.scene.json`), **⧉ Duplicate this scene** (a copy as it is now, "<name> (copy)": [Duplicate](#duplicate-one-way-everywhere-wp-duplicate)), **Rename this
  scene…** (its name and its file's), **Delete this scene** (not the last; the start moves to the first left). All are
  written on **Save**: the project file, the scene open, every scene changed or added; the files of the scenes deleted
  or renamed away removed from its folder. The project's start stays its start (saving another scene does not make it
  the start; *Starts as* sets how the start scene starts when it is the one open). Save as… copies every scene into the
  new folder.
- **Starts as**: how the file starts when opened: *played as a place* (Play; tick *Walking in it* to start walking),
  *its movie played* (a film, or the place's 🎬 Movie of camera clips), *opened to edit* (Edit world). ▶ beside each
  plays it that way now.
- **In this browser**: *Save in this browser*, the [version history](#scene-version-history).

A **•** before the scene's name in the bar means it changed since it was opened or saved. New, Open and the examples
ask first: **Save**, **Don't save** or **Cancel**.

## The project

A folder (`files/project.js`, version 1):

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
  models.json             the imported models its scenes place (objects/modelLibrary.js's library file, their
                          files inside as base64): taken into the browser's model library when it is opened
  range.bake              its start scene's bake (below)
  sounds/bang.wav         a clip's imported audio, a sound file each (FEAT-9; library.json names it)
  thumbnail.png | .svg    its picture in the Open dialog (the start scene's); <id>.thumb.png another scene's
```

- `start`: the scene it opens with and how (`as`, `walk`); `scenes`: its scene files (a project may hold several:
  File › *Scenes* adds, opens, renames, duplicates and deletes them; an example's other scene is opened by
  `?project=<id>&scene=<a scene's id>`).
- `thumbnail`: the project's picture; `thumbnails`: each scene's (`{ "<scene file>": "<picture>" }`, FEAT-9). On Save
  the scene saved is pictured from the editor's view (the world's canvas after the next frame, cropped to 320 × 200,
  PNG: `fileMenu.js` `viewPicture`): `thumbnail.png` for the start scene (the project's picture), `<id>.thumb.png`
  for another. Where there is no view to take (node, the Rig's stage up) and the project has no picture yet, the plan
  drawn from the scene (`sceneThumbnail`, `thumbnail.svg`) is written instead. The examples keep their drawn plans
  (`scenes.mjs export` has no renderer; no headless browser in the tests).
- **Sounds** (FEAT-9): a clip's imported audio is saved as a sound file beside the project, `sounds/<name>.<ext>`
  (`project.js` `soundsToFiles`: the same sound once over every scene saved; its type from the data URL: mp3, ogg,
  wav, webm, m4a, aac, flac, opus), and the library (library.json and the scene files' `library`) names the file
  instead of holding the data URL. Opened, the files are read back into the clips (`soundsFromFiles`: what the clips
  play from; a file missing leaves its cue silent). An older project, its data URLs inside library.json, opens as
  before and is migrated on its next Save. A scene file exported alone (*Export scene file…*) keeps its data URLs.
- `uses`: the example projects its scenes build on (a variant's `base`): referenced, not copied. A variant's base is
  looked up in the project's own folder first, then among the examples.
- A folder without a project.json opens as a project of the scene files in it (the one named like the folder, else
  the first, is its start). A project's library is in library.json and in its scene file too (a scene file alone
  still opens with it; library.json's entries win).
- `showcase` (an example's): its card in showcase.html.

## The scene file

Version 1:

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

- `scene` is a scene description: the engine's models (`src/models/index.js` `MODELS`) with their parameters, a
  terrain's areas and brush layer (its `params.layer`), the weather, a world of places (`zones`, `startZone`,
  `places`), film cameras and the movie, a film's script (`scene.film`), groups placed with their definitions.
  Nothing in it is code. A place held by an object (a city building's inside, below deck) is kept once, in its
  object: `toSceneFile` leaves out the zone `liftPlaces` made of it (models/composite.js lifts it again as the file
  is read, and drops such copies, so an older file holding both reads the same; FEAT-220: the Port city's file
  2.35 to 1.52 MB, the region's 3.30 to 2.16 MB, its insides' furniture no longer twice). The index's `places` counts
  them lifted. A city placed in the editor is saved with what the generator made for it as it opened
  (world/gen/city/citySaved.js: its streets' layout, its buildings' files and furniture, each with what it is `of`), so the
  file is read the next time and nothing is generated ([port city](../world/port-city.md#the-citys-files)).
- `start.as`: `environment` | `movie` | `edit` (`walk`, `zone` optional). Without it a film starts as a movie,
  anything else as a place. `start.story` (optional, FEAT-475): a storyline's id or name, started with the Story
  runner once the file plays (its `library.stories` merged first; one not there gives a message and the scene plays
  without it); the [movie scene](../world/movie-scene.md#playing-it-the-scenes-start-story) writes it.
- A **variant** has `base` (another file's id) and `at` (`zone`, `weather`, `view`, `walkStart`) instead of `scene`:
  the old scenario keys that are now a place of a world (`temple`: the Fantasy world, starting at the temple).
- A **world on another** (FEAT-493, WP-VARIANTPLACES) has `base` and `patch` (and `at` when it starts at a place of its
  base): its differences from its base, the places, objects and settings it adds, takes away or changes, instead of a
  copy of its base's file. The intro is the Fantasy world with Wreck Point and its film (`base: "fantasy"`, 63 kB for the
  copy's 264 kB), heliBattle the carrier world with its helicopters (`carrier`, 8 kB for 48 kB), the region the Port
  city's two cities renamed and moved plus Saltmere, the airports and the country (`portCity`, 720 kB for 2.1 MB).
  Read: the base's scene (a world on another resolved first), its `at`, then its `patch` (`files/sceneFile.js`
  `resolveVariant`; the page and the editor `sceneOfFile`, node `diskScene` and `diskSceneFile`). The patch
  (`files/scenePatch.js`) is a JSON merge patch (an object's keys merged, `null` takes a key away, anything else
  replaces) with `{ "$seq": [ops] }` for an array edited in place (a number keeps that many of the base's items,
  `{ "-": n }` drops, `{ "+": [items] }` puts in, `{ "~": patch }` keeps one patched; the rest kept),
  `{ "$from": "<key>", … }` for an object started from a base sibling (the region's `portCity` is the Port city
  world's `city`), `{ "$order": [keys] }` when its keys are in another order, `{ "$value": v }` for a value that
  would read as a patch. Written, never by hand: `scenePatch(base, scene)` makes it, `applyScenePatch` reads it
  back to the key order. Unlike a place variant it is a scene of its own: its own key (the page's `?scenario=intro`
  opens it as `intro`, its bake its own), listed in the index with `extends` (not `base`), its project `uses` its
  base. A place variant may have a world on another as its base (`heliBattleCamp` on heliBattle).
- **Saving a variant** (the editor's Save, Save as, a project's scene stashed; WP-VARIANTPLACES): a scene opened from a
  variant, either kind, is written as one: its base, its `at`, and only its differences from them as its `patch`
  (`editor/fileMenu.js` `fileOf`, `files/sceneFile.js` `variantOf`; the base's scene kept from when it opened). A place
  variant left as it opened writes its `base` and `at` alone. A copy made of it (⧉ Duplicate as a project or a scene)
  and its bake take the scene whole.
- `library`: what of the editor's libraries the scene uses: the agents and groups it names, the stories with a node of
  it, the clips edited (with their sound cues and imported audio). Opened, they go into the editor's libraries (one of
  the same name replaced).
- An older Export JSON (a bare scene description) opens as a version-1 file.
- One file, not a folder or a zip: a scene has no assets of its own (models are the engine's; imported models are in
  the model library, and in its project's models.json; a clip's audio is a data URL in its clip, or in a project the
  path of its sound file, `sounds/…`). Its bake, being binary, large and made again from the file, goes beside it.

## The examples

`public/examples/` (its README.md says the same) holds:

- `scenes/`: the example projects, one per built-in scene and per old scenario key that is now a place of a world
  (129 in `scenes/index.json` on 2026-12-24). Each has `project.json`, `<id>.scene.json` and `thumbnail.svg` (drawn
  from the scene by `sceneThumbnail`: its start place from above, the ground, the objects as marks coloured by kind; a
  few kB each). `index.json` (`fireSim.examples`: the categories in the showcase's order, and per project its title,
  category, summary, thumbnail, start, scene file, base and zone, places, movie, showcase card, size) is what the Open
  dialog shows without reading every folder. A variant's project (`temple`, `crag`, …) holds only its variant file
  and uses its base's project (`fantasy`, `portCity`): the large worlds are not copied.
- `agents/`, `groups/`, `stories/`: each kind's [library examples](#the-examples-per-kind) and its `index.json`.
- `rigs/`: the rig files ([rig files](rig-files.md)).

Nothing else (`scenes.mjs check` says of anything else that it is not an example). The objects' examples are the
project's object library itself, `public/library/objects/` ([Objects › the library in
folders](objects-editor.md#the-library-in-folders)).

Old addresses still work: an index or a file not found under `scenes/` is read from `public/examples/<id>/`, and an old
address (`?scene=examples/<id>/<id>.scene.json`) from `scenes/` (`files/project.js` `exampleUrls`, `movedExampleUrl`;
`editor/fileMenu.js` `fetchFirst`).

### The files are the source

The page, the editor (the story's scene list), the film stages and the scripts (bench, headless, profile, trace:
`scripts/sceneFiles.mjs` `sceneOf(key)`) open a scene from its file. `src/files/sceneKeys.js` `sceneFiles(read)`
gives `index()`, `entry(key)`, `file(key)`, `open(key)` → `{ key, id, scene, entry, base, zone, page }`; the page's
`pageScenes()` fetches `examples/scenes/`, node's (`diskScene`, `diskSceneTable`) reads the folder. The scene helpers
live there too (`cloneScene`, `zoneScene`, `placeOrigin`, `surroundingsOf`, `placeBoxes`, `SCENARIO_ALIASES`,
`resolveKey` / `openKey` over a table), and the named weathers are a data file (`src/files/rules/weathers.json`, `WEATHERS`).
There is no scene table in code any more.

A scene's data the code reads at start, before the scene's file is open, is a copy beside it that `scenes.mjs export`
writes from the scene and `check` compares (a project's JSON file with `"placesFrom"`): the Port city's coast.json (its
places' frames and `lands.portCoast`, `"landFrom"`) and railLine.json (the railway's line as the scene places it,
`railways.portLine`, `"railFrom"`: src/files/railLines.js; FEAT-205 (c)). A land of several places is a heightmap in the
library (public/library/lands/, src/files/landMaps.js: [the Fantasy world's](../world/fantasy-world.md#the-land-as-a-heightmap)).

### Adding an example

1. Write its project (`public/examples/scenes/<id>/`: project.json, the scene file, the thumbnail; or save it from the
   editor) and list it in `scenes/index.json` (and give it a card in showcase.html: its section is its category).
2. `node scripts/scenes.mjs check [--no-drift]` checks the files as files: the index and each project read (its
   project file, its scene file, its thumbnail), each object of a type the engine knows, each place a start or a
   variant names there, a variant's base an example, the index's entries as the files say (movie, places, page), no
   folder left out of the index, the library files' examples read as their kind (exit 1 on any). Then it says the drift
   of the library examples from the code without failing; `node scripts/scenes.mjs drift` fails on it.
3. `node scripts/scenes.mjs export [id …]` rewrites the project files, the index and the thumbnails from the scene
   files as it reads them (a world on another as one: its patch made again from its scene and its base's, so it reads
   back the same; `node scripts/scenes.mjs vary <id> <base>` turns a whole copy into one, FEAT-493), and the library examples as their files read (`editor/libraryExamples.js`: the agents'
   presets, the groups, the stories are their own source). A film's script is its file's own: export keeps it as the
   file has it. A project's data file made from its scene (`"placesFrom": "<scene file>"`, with `"landFrom": "<land>"`:
   Port City's coast.json, read at start by src/files/coastFile.js) is written whole from the scene (its zones' frames,
   its `lands[<land>]`); `check` fails when it differs.
4. `node scripts/scenes.mjs bake [id …] [--all-places] [--voxel=1]` bakes examples to
   `public/examples/scenes/<id>/<id>.bake` for a build or a demo machine (not kept in git); the editor uses a served
   bake when it still fits. `node scripts/scenes.mjs list` lists them. A bake made is listed (`"bake": "<id>.bake"` in
   its project.json and its entry of scenes/index.json; `export` lists one only when it is on the disk, `check` fails
   when a listed one is not): the page asks for a bake only when the index lists it, so an example without one
   leaves no 404 in the console (FEAT-296). The same for the library's objects (a file not in
   library/objects/index.json not asked for: models/buildingFile.js) and the Poly Haven copy (public/ph/index.json,
   always served).

## Bake

**Bake** (`sim/bake.js`) builds the start place's world now (or every place of a world: *Bake every place*): its
voxels, materials, owners, fuel and temperatures, doors, heaters, people and vehicles as they are put down, and the
drivers' map of its ground. It keeps it in this browser (the last 6 bakes), and with *Save bake as…* as a `.bake` file
beside the scene file.

- Opened again (or restarted while nothing changed, the air temperature included: a running sky clock moves it), the
  place starts from the bake instead of building: the world ×6 quicker in node over all the examples; the carrier's
  flight deck 2.2 s → 0.08 s in the browser. The rest of opening a scene (shader programs, figures, textures) is not
  shortened.
- A bake is keyed by what the build depends on: change an object, the voxel size (the quality setting changes it too),
  the air temperature it starts at, or update the engine past a new `BAKE_VERSION`, and it is stale: the place is
  built as ever (re-bake to have it quick again).
- **Each place packed on its own** (ENG-20): a bake file (and the one kept in this browser) holds every place's snapshot
  gzipped by itself (`pack: "gzip"` in its header), so a world of many places is never read whole. Reading the file
  reads its header and unpacks the start place; another place is unpacked in the background as the page builds it
  ahead (main.js `wantBuilt`: walking, driving, a train or a ship coming near it; `BakeStore.want`), and at most
  `unpacked` places (src/files/rules/sceneBake.json, 4) stay unpacked at once, the least recently wanted let go
  (unpacked again when wanted). A place not unpacked yet when you get there is built as ever. Baking packs each place
  as it is built (`bakeSceneFile`), so baking every place does not hold them all unpacked either. An older bake file
  (gzipped whole) still reads, unpacked whole.
  Measured in node on the Port city's every place (132 places): baked in 83 s, 157 MB packed (1.7 GB unpacked: 4 to
  52 MB a place, 5 MB the median); read with its start place unpacked in 31 ms, another place unpacked in 71 ms, where
  the old file took 4.9 s to unpack whole and held the 1.7 GB.
- Not baked: the renderer's meshes (made from the world in the page, the surface meshed in a worker pool after the
  world is ready: the open was held by the shader programs and the figures, not by them; to bake them needs that
  time measured in a browser first), the textures (they have their own cache), the fires and the air at the start.
- **Engine developers**: bump `BAKE_VERSION` in `sim/bake.js` when what the voxelizer or a model builds changes (it is
  2 on 2026-12-23: generated vegetation seeded by its place).

## Opening a project from a link

- `?project=suvTrack`: an example project, its start scene; `&scene=<id>` another of its scenes.
- `?scene=suvTrack` (an old link): the example project that holds that scene, a project's id or a place of a world's
  (`?scene=temple` opens the `temple` project, its base from `fantasy`'s).
- `?scene=examples/scenes/x/my.scene.json`: an address.
- Each with `&as=environment|movie|edit` and `&walk=1`.
- `?scenario=<key>` opens the key's scene file (`files/sceneKeys.js`: the index, the file, a variant's base; read once
  each) with the link's own parameters (`&cam=`, `&beat=`, `&wind=`… : [Play › deep
  links](play.md#deep-links-and-the-information-pane)); the films (`?scenario=intro`, `officeMovie`, `spellHall`) open
  that way as pages of their own.

### The links that were a scene and parameters (FEAT-9)

The showcase's and the help's `?scenario=` links were audited on 2026-12-24. Those that were a plain scene and a
camera, a place or a time are variant projects now (`SCENARIO_ALIASES` in `files/sceneKeys.js`, written by
`scenes.mjs export`; the city's night a named weather, `CITY_NIGHT` in `src/files/rules/weathers.json`):
`castle` (`&zone=castle`), `greatForestTrunks`, `frigateGunDeck`, `frigateUpperDeck`, `frigateQuay`,
`frigateShipyard`, `cityStation`, `cityTrain`, `cityAvenue`, `railwayLine` (`&cam=…&look=…`: `at.view`),
`cityNight` (`&time=23:00`: `at.weather`). What stays `?scenario=` and why:

| Link | Why it stays |
| --- | --- |
| `intro`, `officeMovie`, `spellHall` | films: a page of their own, their player started with the page (its warm-up, its loading held); `?project=intro` plays the movie too, but the showcase's frame and the film goldens open them as pages |
| `intro&beat=…`, `spellHall&beat=…` | a beat of a running film to jump to (`FilmPlayer.jump`): not a scene's state |
| `seaSpray&wind=…&cam=…` (3) | the scene has no places: a variant's `at` applies to a place (`applyAt`); the wind is the live weather's |
| `portCity&deploy=harbour` | put down walking at a place's deploy point: an action after the load |
| `city&walk=1&riot=60`, `fantasy&zone=island&wind=8&erupt=1` | a riot, an eruption: events started after the load |
| `rainyYard&walk=1&advance=900` | the world run on 15 minutes after the load |
| `city&walk=1&at=…`, `campIsland&walk=1&dryGale=1&at=…` | a stance (x, y, z, yaw, pitch) and walking: a variant's `walkStart` has no pitch; left as links |
- The showcase's cards link to the projects (`./?project=<id>`, `&walk=1`, `&as=movie|edit`), opened in its frame by
  `ui/showcaseHost.js` as the editor opens them.
- A project link takes the same settings as a scenario link (WP-PICFIX): `&zone=`, `&place=`, `&cam=`/`&look=`, the
  weather (`&season=`, `&dryGale=1`, …) and the clock (`&time=`, `&date=`, …) are applied to the scene read before it
  is built (`world/sceneQuery.js` `applySceneQuery`, fileMenu.js `openRead` `adjust`); a place or camera holds the
  camera still unless `&walk=1`.

## A project's scenes in the scene lists

The game menu's scene list (Play › Scene, Quit to the scene list: `ui/gameMenu.js`, the host's `scenes` a getter in
main.js) and the Story editor's scene fields (a scene node's *Scenario*, an edge's *Then load scenario*) list the open
project's scenes first, keyed `@<scene id>` and titled "<project> › <scene>", then the examples (`fileMenu.js`
`sceneChoices`; `project.js` `projectSceneChoices`, `withProjectScenes`). A project of one's own lists its scenes; an
example only when it holds more than one (or scenes were added to it). Chosen, or loaded by a story's node, a `@` key
opens that scene of the open project (`openSceneKey`); with no project open it names nothing (a story that names one
is meant to be played in its project).

## Library files: an agent, a group, an object, a story as a file

The Rig's agents, 👥 Groups, 📦 Objects and the Story each have the Scene's **File** menu at the top of their picker
(the top bar's ▾), one code path for the four (`editor/libraryFileMenu.js`; the format `files/libraryFiles.js`):

- **New …**: the module's own + New (an agent, a group, an object, a storyline).
- **Open…** (Ctrl+O in the module): the same Open dialog as the scene's, filtered to the kind: *Examples* (their
  thumbnails, a chip per category, a search), *Yours* (the library in this browser, each with ⤓ Export), *On this
  computer* (a file imported). An example opened goes into the library (with what it needs) and is selected.
  The 📦 Objects' examples are the project's library itself (`public/library/objects/index.json`), each card its
  object's own picture: the `thumb.webp` beside its entry (the index's `thumb`, the entry's `thumbFile`; see
  [the objects' pictures](#the-library-objects-pictures)).
- **Export “X”…** (Ctrl+S in the module): the one selected as `<name>.agent.json` | `.group.json` | `.object.json` |
  `.story.json` (the save dialog, else a download); **Export all …**: the kind's whole library as one file.
- **Import…**: a file (or several) into the library; an older file is read too.
- A file of these kinds **dropped on the page**, in any mode (a dropped `.agent.json` goes into the agents' library),
  or chosen in the Scene's *Open a scene file…*, is imported; a scene file opens as a scene.

The modules' own buttons go through it: the Groups' ⤓ Export file / ⤓ Export all / ⤒ Import…, the Story's ⤓ Export /
⤒ Import, the Objects' *Object file*, *Export all objects*, *Import…* (Import/Export section). The Rig's animation
library export (the clips and agents as `fireSim.library`, in the animation editor) stays the clips' own file; Import…
reads it too (as agents, the clips with them).

**The file** (`fireSim.item`, version 1):

```
{ "format": "fireSim.item", "version": 1, "kind": "group", "name": "Rescue team", "description": "…",
  "groups": [ { …the group as ai/groups.js keeps it; its members name their agents… } ],
  "deps": { "agents": [ … ], "groups": [ … ],
            "objects": [ { …a model library entry, "files": [ { "name", "type", "size", "data": base64 } ] } ],
            "clips": { "clips": { "c_…": { … } }, "disciplines": { … } }, "animSets": { "soldier": { … } } } }
```

- The item (or every item: Export all) is under its kind's list (`agents`, `groups`, `objects`, `stories`), as its
  library keeps it. `deps` holds what it needs that is not built in: a group's agents (its dog, its people); an
  agent's custom clips (any clip id of the clip library named in him: his skill-tree node clips) with their
  disciplines, his archetype's clip adjustments and the 📦 objects he carries; a story's groups (its conditions name
  them), its people (a talk's or a conversation's `with`) and its objects (by id or name). An object carries its files
  (its `.glb`, its photo, or the 3D files it was imported from) base64 inside. A sculpt is a built-in key; a face, a
  groom, garments (`looks.cloth`), marks and a body are the agent's own data.
- **Import**: an item whose name the library has, different, is a **clash**, asked in a dialog: *Keep both* (the
  file's renamed, "Lena 2"; the file's groups and stories that name it follow; the default for the file's own items),
  *Replace yours* (an object keeps its id: the scenes that place it find it), *Skip (keep yours)* (the default for what
  it carries). The same item is no clash. Clips merge by id (the file's over yours); an archetype's adjustments are
  added where yours have none. A group's or story's id taken by another gets a new one.
- **Older files read**: the Groups' Export JSON (`{ "kind": "fireSim.groups" }`: its members' `agentDef` taken out as
  deps), a bare story, the model library's file (`fireSim.modelLibrary`), the Rig's library export
  (`{ "kind": "fireSim.library", agents, custom, animSets }`), a project's `library.json` (the kind asked for its
  item), a bare agent. A scene file is refused (*File › Open… in the Scene opens it*); the wrong kind says what it is.

### The examples per kind

`public/examples/<agents|groups|stories>/`: each a `<id>.<kind>.json`, its `<id>.svg` (drawn from it: an agent standing
in his clothes' colour, a group's formation from above, a story's graph) and the kind's `index.json`
(`fireSim.itemExamples`: kind, categories, items: id, title, category, thumbnail, file, summary, size). Written by
`node scripts/scenes.mjs export` (`editor/libraryExamples.js`, `EXAMPLE_KINDS`), compared by `check` / `drift`. The
groups' and the stories' files are their own source (FEAT-205: read by files/exampleItems.js through the folder's index:
ai/groups.js `GROUP_PRESETS`, ai/crews/crewGroups.js `SHIP_CREW_GROUPS`, story/examples.js; export writes them back as
read, the index's summaries and the thumbnails from them; a new one is its file and its entry in the index): the groups'
presets, the rescue team's two groups (Rescue team, Casualty: from its scene file) and the ships' crews, and the three
stories (the castle gate, the riots, the castaway). The agents' are made from the code: the agents' presets (Foot
soldier … Jeep) and the rescue team's people (Lena, Tom, Ines, Ravi, Kaya the dog, Jonas). Objects have no example files: the 📦 library is their example
set, so Open › Examples for objects lists the library.

## Scene version history

**🌍 Scene ▾ › 🕘 Version history…** (`editor/versions.js`): the scene's versions, newest first, kept in this browser
(IndexedDB `fireSimVersions`, by the scene's name): kept by hand (*Keep this version*, with a note), on *Save in this
browser*, and by themselves every five minutes of editing while something changed (the last 20 automatic ones,
`KEEP_AUTO`). *Open* puts one back as the scene (undo goes back to before it). Undo itself (↶ / ↷, Ctrl+Z) keeps the
last 60 whole-scene states of Edit world and the Terrain mode.

## Files to keep on a shared page

The film recorder's video (`cinema/director.js`) and the JSON exports (the scene, a story, an animation, the library,
library files) are handed over by `ui/saveFile.js`: on a page published on claude.ai (the editor built as one file,
`scripts/build-rig-artifact.mjs`) through the page's `downloads` capability, which asks the viewer (publish it with
`capabilities: { downloads: true }`); anywhere else by a download link.

## Saving to the project: one way everywhere (WP-SAVEUNIFORM)

Every editor block that edits a rules or data file of the project saves the same way (FEAT-273; the user's rule of
384/387, "make uniform"; the lead's sorting of 748, 755, 762, 771, 772, 2026-12-30):

- **Kept in this browser at once.** Each edit is kept as it is made (the block's own store), read back when a page opens.
- **💾 Save to the project** writes the file in the repo through the dev server: `npm run dev`, or
  `npm run serve -- --dev-save` (`POST /__dev/rules`, scripts/devRules.mjs; only from this machine). Without the dev
  server it says so (run `npm run dev`) and the edits stay in this browser. A save the server refuses (a value out of
  place) is said so too.
- **⇩ Export** is always there: the file handed over (`ui/saveFile.js`), to put in the project by hand.
- **No automatic downloads.** No block hands a file over unless ⇩ Export is pressed.

One shared helper, not one per block: `src/ui/projectSave.js` (`SAVE_LABEL`, `EXPORT_LABEL`, their tooltips,
`saveToProject(run, { file, detail })` → saved, kept or failed with its message; `exportFile(text, name)`), on
`src/files/rulesToProject.js` (the posts to the dev server; `DEV_SAVE_HINT`). The blocks:

| Block | File | 💾 writes |
|---|---|---|
| ✎ Emotions (human.html, the Rig's 😀 Face) | src/files/rules/faceEmotions.json | `emotions` |
| The Rig's ▸ Wounds (Test physics › 💥 Hit) | src/files/rules/hitMarks.json | `types`, `size`, `paint` |
| The Story's Factions pane | src/files/rules/factions.json | `factions`, `relations` |
| The Rig's workbench (Tuning, Layout, weights, every table; 📁 Import/Export) and 🎬 Rig events | public/examples/rigs/`<name>`.rig.json | the whole file (`POST /__dev/rules { rig, text }`: only a file the folder's index lists) |
| The Rig's ⇪ To the project (animations) | src/files/clips.js | the library (`POST /__dev/clips`, `npm run serve -- --dev-save`) |

Saved elsewhere, as before: 📦 Objects' Save to the project (`/__dev/objects`), a person's groom, face and speech into
his agent (💾 Save to agent: the Rig's library, not a file). 📦 Objects' *Save rig file* keeps a new rig file in this
browser (⇩ Export beside it): a new rig file joins the project by hand (its line in public/examples/rigs/index.json).

The assistant's tools save the same way with `save: true`: `defineEmotion`, `tuneHitMarks`, `setFactions`,
`setRigTuning` (once the change is in place: `saved`, or `kept: 'this browser'` with `notSaved` saying why).
`designBody` sets the head skin's stiffness too (`skin.stiffness`: the body's `headSkin`, 762).
`test/saveUniform.test.js`, `test/woundTune.test.js`, `test/factions.test.js`, `test/faceEdit.test.js`.

## Duplicate: one way everywhere (WP-DUPLICATE)

To start a variant from something that exists (FEAT-451; the user, 2026-12-30: "to make editing a variation easier, can
we clone a rig, object, scene or group to start off from?"), every editor duplicates the same way:

- **Where.** **⧉ Duplicate “X”  Ctrl+D** in the module's ▾ picker (its File section: the Rig's agents, 👥 Groups,
  📦 Objects), **⧉ Duplicate** at the head of its second row (`libActs`), and a card's **right-click** menu in File ›
  Open… (yours: ⧉ Duplicate; an example's: ⧉ Duplicate, a copy of it into your library). The Scene: **⧉ Duplicate…** in
  the 🌍 Scene ▾ picker's File section, **⧉ Duplicate this scene** under *Scenes*, an example card's right-click
  *⧉ Duplicate as a new project*.
- **Ctrl+D** duplicates the one open in the Rig (an agent), 👥 Groups and 📦 Objects. Where Ctrl+D meant something
  already it still does: Edit world's selection (an object), a terrain's picked area, the Story's nodes. In Edit world
  with nothing selected, Ctrl+D is the scene's ⧉ Duplicate….
- **What.** A copy of everything, named "<name> (copy)", then "(copy 2)", "(copy 3)" … (a copy's copy counts on, not
  "(copy) (copy)"): an agent's looks, kit, clips, voice, groom, bandages; a group's members, formation, home and its
  whole behaviour (layers, orders, cues, a graph); an object's mesh and files, regions, materials and layers, pieces,
  lines, LODs, groom, rig and the clips kept for it, and its library pieces (children), each copied with it. A fresh id
  (re-pointed where the item names itself). Fields a library does not know yet are kept on the copy (`keepUnknown`):
  what the library then keeps is what it saves.
- **Built-in items.** A preset agent or group, a project-library object, an example (a card's right-click): copied into
  your library, yours to edit; the original stays as it is.
- **Saved and opened.** The copy is kept as every library item is (this browser's library: the agents', groups',
  objects' store; their 💾 and ⇩ as before) and opened in its module, a toast saying so.
- **One undo step.** **Ctrl+Z** right after (the copy still as made, still open) takes the copy out and opens the
  original again; once the copy is edited, Ctrl+Z is the module's own undo. The Scene's duplicate is one step of the
  scene's undo.
- **A scene** asks how (when there is a choice): **As a new project** (the scene as it is now, a project of its own in
  this browser, unsaved: Save asks for its folder, as Save as does; kept in the version history), **As a new scene of
  this project**, **As a variant of it** (a scene file naming this one as its `base` and where it starts: its place and
  view, files/sceneFile.js `variantFile`; offered when the scene is a kept file of a project or an example).

One shared module, not one per editor: `src/files/duplicate.js` (`copyName`, `deepCopy`, `repoint`, `keepUnknown`,
`duplicateRecord`, `DuplicateHistory`), its numbers and labels in `src/files/rules/duplicate.json`. The libraries'
`duplicateAgent` (ai/agents.js), `duplicateGroup` (ai/groups.js), `duplicateObject` (objects/library.js) use it; the
editors' side is `editor/libraryFileMenu.js` `duplicate` (agents, groups, objects; `duplicateExample`, `copyText`) and
`editor/fileMenu.js` `duplicate` (the scene). The assistant's **`duplicate`** tool (kind, name) copies an agent, group or
object the same way (its file, the main item renamed, taken in: one undo step). `test/duplicate.test.js`.

## Files

- `src/files/sceneFile.js`, `project.js`, `sceneKeys.js` (the formats and the scenes by key: the game's too, so not in editor/: WP-EDITORSPLIT)
- `src/editor/openDialog.js`, `fileMenu.js`, `versions.js`
- `src/editor/libraryFileMenu.js`, `libraryFiles.js`, `libraryExamples.js`
- `src/sim/bake.js` (`BAKE_VERSION`), `src/ui/saveFile.js`, `src/ui/projectSave.js`, `src/files/rulesToProject.js`, `src/files/rules/weathers.json`
- `scripts/scenes.mjs` (check, drift, export, bake, list), `scripts/sceneFiles.mjs`
- `public/examples/` (scenes, agents, groups, stories, rigs; its README.md)
- Tests: `test/sceneFiles.test.js`, `test/projects.test.js`, `test/projectScenes.test.js`, `test/sceneKeys.test.js`, `test/libraryFiles.test.js`,
  `test/libraryFileMenu.test.js`

## Limits

- The folder dialog with write access is Chrome and Edge only; elsewhere a folder opens read-only and Save goes to
  Save as (a download).
- Bakes are not kept in git; a served bake is used only while it still fits. A served bake is fetched whole (the Port
  city's every place, 157 MB) before its start place is unpacked; fetched by range it would not be.
- Undo is whole-scene, 60 steps (Edit world and the Terrain mode).
- A project's library.json is the library of the scene saved (each scene file keeps its own too, and they merge when
  opened); the sound files a later save no longer names stay in sounds/ (not swept).
- The rendered picture is taken as the view is at Save (in Edit world, the editor's camera); the examples' pictures are
  the drawn plans till a capture script pictures them (a headless browser: the integration's).

## History

- [Phase DH — the editor's files](../../plans/history/plan3-da-dn.md#phase-dh--the-editors-files-new-open-save-as-bake-scenes-as-data):
  New, Open, Save as, the bake, scenes as data.
- [Phase EP — example projects in a folder](../../plans/history/plan3-eo-ez.md#phase-ep--example-projects-in-a-folder-opened-like-any-project).
- [Phase FW — library files](../../plans/history/plan3-fo-fz.md#phase-fw--library-files-the-rigs-agents-groups-objects-and-story-open-save-import-and-export-as-the-scene-does).
- [Phase HC — the library's objects named and in folders](../../plans/history/plan3-hc-hi.md#phase-hc--the-librarys-objects-named-and-in-folders-librarylayout):
  the objects' example copies dropped.
- [Phase HE — scenes from their files](../../plans/history/plan3-hc-hi.md#phase-he--scenes-from-their-files-scenessource): the scene
  table in code deleted (FEAT-205); FEAT-177 moved the example projects under `scenes/`.

## The library objects' pictures

Every object of the project's library has its picture beside its entry (FEAT-270): `thumb.webp`, 256 × 192, the
object drawn by the editor's stage (`render/stage.js` `thumb`: its studio light, the world's exposure and grade)
with the camera framing the whole object (its bounds' sphere in the narrower view angle, from a three-quarter view:
`editor/objectThumb.js` on `editor/focusFrame.js` `frameSphere`). The entry names it (`thumbFile`) and the rev it
shows (`thumbRev`); the index lists it (`thumb`). The numbers: `src/files/rules/objectThumbs.json`.

An object composed of others is pictured composed (FEAT-303, `editor/objectThumb.js` `composedParts`, `pictureCtx`):
a city building's file is its ground slab, its facades, windows, doors and roof pieces of `buildings/city/parts` laid by
its layout, so its picture lays each piece's model in (placed by its middle, as `models/buildingFile.js` `assembled`)
for the whole building (every storey, roofed, from outside). An object made by its design with no model file (a water
prop's layout with parameters) is built from its layout's shapes (`designedModel`); one whose layout lays other library
objects, not shapes (the drone camp, `props/military/drone-camp`: its HESCO ring, tents, desk, pads, mast, jammers), is
composed from them at its parameters' defaults, as the world lays it (`composedParts`; `designedBuildable` counts it,
WP-PARKS3). An animal head (FEAT-354,
WP-DOGTHUMB: an entry's `animalHead`, `objects/animalHead.js`, such as `anatomy/animal-heads/dog`) is built as
human.html builds it (`animalHeadModel`: `render/dogHead.js` `loadDogHead`, its sculpt's masses or its own model file,
in the apes' coat; the cloth preset `src/files/rules/headCloth.json` `presets[animalHead.cloth]`).

The other objects made by their design with no model file are built as human.html builds them (FEAT-270, FEAT-303,
WP-DESIGNTHUMBS: `editor/designedThumb.js` `designedPlan` says what to build for an entry, a node-testable plan;
`designedScene` builds it in the browser), framed so the whole of it shows; the numbers are
`src/files/rules/objectThumbs.json` `designed`:

- **A head preset** (`anatomy/heads/<id>`): the bare figure (human.html's man, no person drawn over him) with that head
  (`looks.face.head`), the sex's body, sex and hair as human.html's Head choice gives them
  (`src/files/rules/humanHeads.json` male, female); his head and shoulders framed from the front (`operator/anatomyLayers.js`
  `anatomyRegionBox` 'head' with his shoulders' joints: `designed.frames.head`). **The ICT head** (`anatomy/heads/ict-face`):
  the one size fits all head, framed so.
- **A teeth set** (`anatomy/teeth/<id>`): the figure with it (`looks.face.teeth`), his jaw open and his upper lip raised off
  the teeth (`designed.mouth.teeth`); **a tongue set** (`anatomy/tongues/<id>`): with it (`looks.face.tongue`), the
  tongue out (`designed.mouth.tongue`). The mouth is framed close from the front on its own bounds: the ICT head's lip
  landmarks as posed (`operator/ictHead.js` `ICT_LANDMARKS`; `designedThumb.js` `mouthBox`, `designed.frames.mouth` and
  `tongue`: the tongue's frame lower and further out); with no ICT head shown yet, a box round the head joint plus
  `at` in the head's frame.
- **An outfit** (`kit/outfits/<id>`): the bare figure dressed in it for the rules' seed (`ui/humanLabUx.js` `outfitFor`, as
  human.html's `&outfit=<id>`), its own garments alone (the plan's `garments`: `people/kit/outfits.js` `outfitDress`'s);
  **the figure** (`creatures/humans/human`): the bare body in the plain dress. The whole figure framed (`anatomyRegionBox`
  'whole', its pad all round).
- **Every figure** (WP-DESIGNTHUMBS2) has his arms down at his sides (`designed.arms` 'rest', human.html's `&hands=rest`:
  an unarmed man's boxer's guard put a fist before the face) and his face held still and neutral (`designed.face`: the
  eyes open, no blink caught, the brows and lips at rest). With no outfit (a head, teeth, a tongue, the figure) he wears the
  plain dress (`designed.plain`: a neutral top and shorts, garments by patterns), so his bare body is drawn: a figure with
  no garment by pattern wears the soldier's painted camouflage. An outfit with no garments of its own (the civilian, the
  climber, the rescuer, the jet pilot, the reveller: their clothes are chosen elsewhere) wears the plain dress too.
- **Pictured dressed, or not at all** (WP-DESIGNTHUMBS3: the lead's bake after WP-DESIGNTHUMBS2 still showed the heads'
  shoulders in camouflage and the knight in camouflage with none of his garments: the settle loop's time ran out on a
  fresh page before his bare body, sculpted in workers, was in, and he was pictured in his old painted clothes). His bare
  body is awaited before he is built (`operator/clothFigure.js` `prefetchAnat`), and `designedThumb.js` `dressForPicture`
  sets this figure alone for the picture: his detail meshes, his cloth at the rules' rung (`designed.cloth.tier`, 0: the
  drape as baked, never the painted or far mode a small picture's distance would choose), his bare body under it, his
  outfit's painted clothes off (`uGOn`). The settle waits for `pictureCloth(fig).ok` as well as `dressedNow`, within
  `designed.settle.maxSec` from the start; a figure not dressed by then fails its picture (the bake's FAIL line) rather
  than keep a camouflage one. The game's own cloth ladder is untouched.
- **Two clocks: his loads, then his dressing** (WP-DESIGNTHUMBS4: the lead's bakes failed the first batch of a run, 24
  figures, every one `not dressed in 60 s` with no garment and no bare body, while the next page load's batch baked
  fine). The 60 s ran from before his assets and bare body were loaded; on a fresh page nothing is kept in the browser yet
  (his skin, the drapes, the ICT head at rest, the hair, the cloth's looks are all worked out afresh, in workers and on the
  page), so his loads took his whole time and his drapes were asked for in the last frame. Now his loads (his assets, his
  bare body, his head, teeth or tongue set) have `designed.settle.loadSec` from the start, and his dressing
  `designed.settle.maxSec` from his build (`settleVerdict`); the loop also waits while his drapes are still asked for
  (`waitDrape`). A figure that still fails says which phase and what was pending (`waitState`: his clothes, the drapes
  waited on, his bare body, his head, the hair, the page's workers, the sculpt's parts out), in the bake's FAIL line.
  The page's own timeout per object (`bake.objectTimeoutSec`) is over both clocks, so a figure is never cut off while it
  goes on in the page beside the next. "Dressed" for a figure with no outfit (a head, teeth, a tongue, the figure): his
  plain dress's garments drawn on his bare body. The page's worker pool also starts a task queued behind an open worker
  (the sculpt's) as soon as that worker is let go (`ui/workers.js`: it waited for the next task to come or go).
- **The drape that never came** (WP-DESIGNTHUMBS5: the lead's bake after WP-DESIGNTHUMBS4 failed all 26, each figure
  loaded and then waiting in the dressing phase with `waitDrape: true`, the pool's drape and hair workers busy for good):
  the drape and hair worker scripts set their listener after their modules, some of which wait at their top for files,
  so the first job a new worker was sent went to no listener and was never answered. They set it first now, and a task
  not answered in time is rejected and made on the page's thread ([a task never left waiting](../sim-core.md#a-task-never-left-waiting-wp-designthumbs5)).
  A failed picture's `waitState.workers` also names the oldest task in flight a kind (`oldest`, seconds) and the timeouts.
- **The dog tongue's dark marks** (WP-DESIGNTHUMBS4): the ICT tongue box's faded edge (its mask under 0.5) was drawn as
  the mouth's dark inside but moved out with the tongue; beside a long tongue it hung out over the lower lip (the dog's set
  17 mm, the chameleon's 64 mm). Every vertex the tongue moves by at least `face.json` `ictTongue.shade` (0.05) of its
  move is now drawn as the tongue (`operator/ictHead.js` `ictAttributes`): none of the mouth's inside leaves the mouth.
- **The samurai's black chest** (WP-DESIGNTHUMBS4): his blackened lamellar multiplied its plates' map, lacing and all, by
  the near black lacquer, one black slab; now the lacquer's tones are painted in the plates with the red lacing on them and
  the material left white (`operator/kitGear.js` `armourDress`, `lamellarTexture`); steel lamellar as before.
- **Pictures fixed again** (WP-PICFIX): the samurai's lacquer and lacing from his outfit's colours (kit.json
  `lamellarLook`); the tongues' upper gums left home and the tongue kept under the upper lip (face.json `ictTongue`
  `jaw`, `edge`); the drone camp's pieces drawn red in pictures: their drawn parts' `color` was a placeholder
  (#994040) the world never reads (it draws them by `look:` and `tint`), now each the colour the world draws; and a
  picture hides a piece's voxel-only parts (`editor/objectThumb.js` `voxelParts`, hidden parts named as a drawn part
  plus " (voxels)").
- **The water wheel** (`props/water/water-wheel`): the wheel as `render/waterworks.js` draws it (`models/wheelDrawn.js`
  `wheelShapes` from its parameters' defaults and its entry's `wheel` block, the paddles its model file's default), its
  axle, standing on the ground.
- **The frigate's cabin light** (`ships/parts/frigate-cabin-light`): the great cabin's gallery lights
  (`render/frigateHull.js`), her palette's cabin glass lit as at night (its glow at `designed.cabinLight.lit`; solid,
  `opaque`: see-through, the panes came out flat grey) and gilt mullions.

A figure is stepped a frame at a time until his head (the ICT head, not its far rung), hair and clothes are in
(`designed.settle`; his garments drawn on his bare body, `operator/clothFigure.js` `dressedNow`: pictured before, an
outfit's legs showed the soldier's painted clothes), then pictured and let go. `test/designedThumbs.test.js` checks every such object has a plan or its layout's shapes and how each is framed;
`test/libraryThumbs.test.js` then requires their pictures like any other's.

- **The bake**: `node scripts/objectThumbs.mjs` starts a dev server (or uses `--url`), opens
  `tools/objectThumbs.html` in a headless Edge (its own profile under %TEMP%, closed and removed at the end) and
  pictures every object lacking one, or whose picture shows an older rev (or, with no rev noted, is older than its
  files by more than the rules' slack): a batch per page load; an object that does not load is skipped and listed.
  `--all` every object again, `--only a/b,c/d` those, `--list` says which without baking, `--browser`, `--batch`.
  One headless browser on the machine at a time: the integration runs it, not an agent.
- **Live, in the Open dialog**: a tile whose object has no picture file draws it when it comes into view (its model
  loaded as the world draws it, pictured by the stage, framed the same way), two at a time, never waited for; the
  picture is kept in this browser (the model store's thumbs, by id and rev), so the next Open shows it at once.
- **Saved from the editor** (📦 Objects › Save to the project, the assistant's `saveObjectToProject`): the object's
  picture (`renderThumb`, the same framing) is written beside it with its rev; saved again without a new picture,
  its picture file is kept (and redone by the next bake when the rev moved on).
- `test/libraryThumbs.test.js` checks every index item has its picture file: skipped (saying so) until 90% have one,
  strict after the bake.
