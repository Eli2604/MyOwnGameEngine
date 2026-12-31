# A movie scene from the islands and the people, step by step

The last of the three movie scripts ([FEAT-475](../../plans/PLAN.md#feat-475), WP-MOVIESCENE): it takes the island region
made by [islandsFromPlace](islands-from-place.md) and the people made by
[personFromPicture --shell](../local-3d-generation.md#the-shell-in-the-world-and-kept-in-the-library-wp-shellworld),
places the library's objects by the harbour, the town and a camp, adds a storyline of the Story editor and groups of the
Groups editor (townsfolk, a crowd on the quay, a garrison with its camp and patrol, raiders, an elephant ride round the
town with its riders in its howdah (FEAT-480), animals by the climate),
sets the walk-in point at the harbour and writes it all as ordinary scene files. Then it prints the link that drops you in
walking, with the story running. Like the other two scripts, every step is checked (a PASS or FAIL line with its
numbers), every step gets a picture from one map camera, and the pictures and a flight are numbered as one frame
sequence for a movie.

```
node scripts/movieScene.mjs                                the Falklands (islandsFromPlace's default), the newest --shell people
node scripts/movieScene.mjs --preset fiji                  any of islandsFromPlace's places (--preset, --lat/--lon/--radius, --place, --biome)
node scripts/movieScene.mjs --islands <islands.scene.json> a region scene made before (no network needed for the islands)
node scripts/movieScene.mjs --people a,b,c                 person.agent.json files, --shell run folders or library ids local/pictures/<name>-<hash>
node scripts/movieScene.mjs --mock                         offline: the islands' mock and two people made by personFromPicture --mock --shell
   [--no-shots] [--no-pictures] [--out <folder>] [--url <dev server>] [--browser <exe>]
```

Without `--people` it takes the newest `--shell` run in `bench/person-from-picture/`. A real run is therefore:

```
node scripts/personFromPicture.mjs --shell <picture>       once per person (or reuse runs made before)
node scripts/islandsFromPlace.mjs                          once (or let movieScene run it)
node scripts/movieScene.mjs --islands bench/islands-from-place/<run>/islands.scene.json --people bench/person-from-picture/<run1>,bench/person-from-picture/<run2>
npm run dev                                                then open the printed link
```

The output goes to `bench/movie-scene/<date-time>/` (gitignored): `step01-islands.png` … `step08-scene.png` (the maps),
`step08-view-<place>.png` (the scene in the editor, when a browser runs), `frames/flight-0001.png` …,
`movie/frame-00001.png` …, `movie.scene.json` and `project.json`, `storyline.story.json` (the storyline as a Story library
file), `islands/` (the islands run, unless `--islands`), `people/` (`--mock`'s people), `attribution.txt` and `log.json`.
It prints the FFmpeg command that joins the frames and the link to play:

```
http://localhost:5173/?scene=/bench/movie-scene/<run>/movie.scene.json&as=environment&walk=1
```

`--no-shots` skips the browser (the maps are still drawn, the flight goes over the map); `--no-pictures` skips all
pictures. The script exits 1 when a step fails.

## The steps

| # | Step | What it does | Its checks |
|---|---|---|---|
| 1 | islands | Runs islandsFromPlace (or reads `--islands`) and picks the focus area with the most houses and a harbour (`focus` in the rules) | a scene file; an island region (scene.geo); a focus area with a harbour and houses |
| 2 | places | Finds the harbour (dry land at a pier's land end, else its shallower end, else the boats), the town (an open place among the houses), then the camp, pasture, shore and far coast on rings round them (`spots`), each on dry, gentle, free ground, spread apart | the harbour by its pier or boats; the town by its houses; every place on a walkable focus zone |
| 3 | people | Reads the people (agent files, `--shell` runs, library entries; a library entry becomes the blank person with `looks.shell`) and puts them as walkers: the first greets you on the quay, the others walk in the town (`people.slots`) | the people read; at least one placed; each with his shell |
| 4 | objects | Puts the library objects of `objects.list` (crates, barrels, a container, lamp posts, a stall, a cart, a well, a flag, a van…) by their place, on free dry land, turned to face it | every object in the library; each on free dry land |
| 5 | groups | Adds the camp (a terrain area with the library's `military-camp` set-up) and the pasture, then casts the groups of `movieScene.groups.json` at their places with their routes and home areas; the animals by the climate (`groups.animals`) | townsfolk and a crowd; the garrison at home in its camp and a patrol on a route; the set-up a library file; animals of the climate; every behaviour graph sound (groupFlow checkFlow); every group cast |
| 6 | story | Fills the storyline of `movieScene.story.json` with the scene's names (zones, the greeter, the region, the town) and checks it: places, groups and people exist, every storyline ends; then a dry run with the Story runner | every storyline ends; its places, groups and people in the scene; a dry run to an ending |
| 7 | walkin | Sets the start a few metres back from the harbour spot, facing the town (`walkIn`), and the scene's start zone; with `walkIn.aboard`, aboard the ferry coming in to the nearest ferry stop (see below) | in a walkable place; on dry ground; the scene starts there; `aboard`: the stop, or why on the quay |
| 8 | scene | Writes `movie.scene.json` with `start: { as: environment, walk, zone, story }` and the agents, groups and storyline in its library, reads it back | reads back; starts walking at the harbour with the story; the storyline in its library; every group with its definition; every person with his agent |

## The data

Every number and rule is in a data file; the code only follows them.

- [src/files/rules/movieScene.json](../../../src/files/rules/movieScene.json): the output names, what makes a focus area,
  the places (rings, slopes, clearances), the people's slots, the objects list, the camp and pasture areas, which group
  goes where, the animals per climate, the story's dry run, the walk-in, the mock and the pictures.
- [src/files/rules/movieScene.groups.json](../../../src/files/rules/movieScene.groups.json): the groups as a Groups
  editor library file (`fireSim.item`, kind `group`): `movie-islanders`, `movie-quay-crowd`, `movie-garrison`,
  `movie-patrol`, `movie-raiders`, `movie-elephant-ride` (seven townsfolk on an elephant, its ridden animal:
  [an animal as a group's vehicle](../creatures/land-animals.md#an-animal-as-a-groups-vehicle-the-elephants-howdah-feat-480)) and the animal groups (sheep, horses, cattle, goats, chickens, village dogs, shore
  birds, penguins, upland geese). Each has its [behaviour graph](../editor/group-behaviour-graph.md).
- [src/files/rules/movieScene.story.json](../../../src/files/rules/movieScene.story.json): the storyline "Off the
  ferry" in the [Story editor's format](../editor/story.md): arrival at the harbour, a talk with the greeter on the
  quay, the town, the patrol by the camp, the incident (the raiders turn hostile at the far coast), and the endings "The
  raiders driven off" and "Nightfall". Names in it starting with `@` (`@harbour`, `@town`, `@camp`, `@coast`,
  `@greeter`, `@scene`) and texts with `{region}`, `{town}`, `{harbour}` are filled from the scene.

To change the story, open `storyline.story.json` in the Story editor, or edit the rules' story file and run again.

The animals by climate: subpolar (the Falklands) sheep with sheepdogs, horses, a Gentoo penguin colony on the shore,
upland geese on the pasture and gulls by the coast; tropical (Fiji) village dogs, chickens, goats; temperate sheep,
cattle, horses. The penguin and the goose are bird species of src/files/rules/birds.json (`penguin`: grounded, never
perching, often in the water; `goose`: flies, swims, a gander's and a goose's coat), with library entries
`creatures/birds/penguin` and `creatures/birds/goose` (their coats and feather tracts, and since WP-SEABIRDS each its own
body: figure, mesh and levels; see [animal life](../creatures/animal-life.md#the-gentoo-penguin-and-the-upland-goose)).

## The start aboard the ferry

With `walkIn.aboard.on` the walk-in start says `aboard: { station, secs }`: the ferry stop by the harbour in the walk-in's
zone within `near` m (geoCast.js `ferryStops`), else the nearest stop in another zone within `near` m, the walk-in then
moved to dry land within `dryWithin` m of that stop in its zone (that zone the scene's start; the step says
`moved`). Playing it, the engine (src/world/transport/routes/ferryArrival.js, numbers in
src/files/rules/ferryStart.json) makes a trip for one of the line's ferries that comes in there in about `secs` s,
put afloat on this place's water: along its line's own last leg when that stays inside the world's edge for `minOut` m,
else straight in from the longest clear run of `headings` ways round the berth over `depth` m of water. Its deck is a
walk body (ferryAfloat.js `deckBoxes`: its decks as drawn, src/files/rules/ferryAboard.json `plan` (WP-FERRY2): the
main deck, the saloons, the upper deck and the stairs up to it, the benches, its rails the rig's `deck.*` in
transit.rig.json); once it is afloat you stand on the open deck aft facing the bow, riding with it to the quay
(player/trainRide.js `boardStart`). No stop, no clear water, or the ferry not afloat in `giveUpAfter` s: you start on
the quay, and `w.aboard.why` says why.

## The story across zones

A storyline condition can name the zone it reads (`{ group: Raiders, state: down, zone: @coast }`) and an action the
zone it acts in (`{ zone: @town, agent: Civilian, feel: joy }`). The Story runner remembers what it saw in each zone
(story/zoneMemory.js), so the raiders driven off at the coast still count when you are back in town, and an action for
another zone waits until that zone runs, or applies at once in a running neighbour's world (the optional `worlds()`
hook). The movie's storyline uses both: "Word reaches the town" after the raiders are down at the coast. See
[the Story editor](../editor/story.md#conditions-and-actions-across-zones).

## Groups that cross zones

A group's members walking past their world's edge are handed to the neighbouring zone's world (sim/groupCrossing.js
`carryGroups`, numbers in src/files/rules/groupCrossing.json): moved into its frame, their goals, areas and flee points
moved with them, a `groupCrossed` event in both worlds. The movie's patrol (`"cross": true` in the cast) keeps its
route toward the town when the way is over land (geoCast.js `overLand`); the groups step says which routes cross.

## Playing it: the scene's start story

A scene file's `start` can name a storyline: `"start": { "as": "environment", "walk": true, "zone": "<zone>", "story":
"<story id or name>" }`. Opening it (the File menu, or `?scene=`) merges the scene's library (agents, groups, stories)
into the browser's libraries, plays it walking at the zone's `walkStart`, then starts the storyline with the Story runner
(src/editor/fileMenu.js `startStory`). A storyline not in the library gives a message and the scene plays without it.
See [projects and files](../editor/projects-and-files.md).

## The fly-through at the end (FEAT-478)

The scene's start place (the town you walk in at) gets the [fly-through of a city](../editor/films.md#the-fly-through-of-a-city-feat-478):
a film camera and a sequence *Fly-through* of its Movie from its streets, houses, parks and harbour, written into
movie.scene.json before it is read back. With a browser it is filmed (frames/fly-0001.png …, each held to the movie's rate
after the route's flight) and played live in the page (its Movie sequence, the story's groups and the town's life
running) while the frame rate is measured; without one it is drawn over the map. The run's log names its places and
times (`record.flyThrough`); in the editor: Edit world › 🎬 Movie › Fly-through › ▶ Play movie.

## The frame rate of a run (FEAT-477)

The three movie scripts (scripts/personFromPicture.mjs, scripts/islandsFromPlace.mjs and this one) record the frame rate
at every pictured step and over the fly-through, with the shared helper scripts/fpsLog.mjs (its numbers
src/files/rules/fpsLog.json):

- **in the page**: after each step shot in the editor (step08-view-*) the page's frames are timed for `stepMs` ms
  (requestAnimationFrame) with the renderer's draw calls and triangles (window.fire.view.renderer, the F3 profiler's);
  the fly-through is measured while it plays live, at most `flightMaxSec` s. The person page
  (tools/personFromPicture.html, no frame loop of its own) draws each step again `benchFrames` times, each timed to the
  GPU finishing it (personShots.fps). The steps drawn in node (the maps) say "not measured";
- **the numbers**: frames, the average fps and ms, the **1% low** (the slowest 1% of the frames' average, as fps), the
  worst frame, the 95th percentile, the most draw calls and triangles;
- **fps.json** next to the pictures, one per run: `{ format: 'fireSim.fpsLog', script, started, mock, page, overall,
  entries: [{ label, kind: 'step' | 'flight', … }], compared }`;
- **compared with the last run**: the latest earlier run's fps.json in the folders beside it (the same script, the same
  kind), each step by its label and the whole over the steps both measured: better or worse and by how much (fps up is
  better; the worst frame, draw calls and triangles down; within `samePct` % the same), printed at the end and kept as
  `compared` (the log's `record.fps` its verdict);
- **without a browser** (`--mock --no-shots`, `--no-shots`) the numbers are made up, stable for each step, and marked
  `mock` everywhere (a mock run compares only with mock runs).

## Files

- scripts/movieScene.mjs: the steps, their checks, the maps, the flight, the frames.
- scripts/fpsLog.mjs, src/files/rules/fpsLog.json, test/fpsLog.test.js: the frame rate of a run (FEAT-477).
- scripts/flyThroughShots.mjs: the fly-through put into the scene, filmed and played live (FEAT-478).
- src/world/gen/geo/geoCast.js: the pure logic (zones, ground, places, people, objects, areas, groups, the story's
  names and checks, the walk-in).
- src/files/rules/movieScene.json, movieScene.groups.json, movieScene.story.json: the data.
- src/files/sceneFile.js (`start.story`), src/editor/fileMenu.js (`startStory`): the engine's part.
- src/world/transport/routes/ferryArrival.js, service.js `arriveAt`, ferryAfloat.js `deckBoxes`,
  player/trainRide.js `boardStart`, src/files/rules/ferryStart.json: the start aboard the ferry.
- src/story/zoneMemory.js, story/runner.js: the story across zones. src/sim/groupCrossing.js,
  src/files/rules/groupCrossing.json: groups crossing zones.
- public/library/objects/creatures/birds/penguin, .../goose: the penguin's and the goose's entries.
- test/movieScene.test.js: the arguments, the data, the story's names and checks, a mock run end to end, `start.story`
  through the scene file and the File menu. test/ferryStart.test.js, test/storyZones.test.js,
  test/groupCrossing.test.js, test/falklandBirds.test.js: the four parts of WP-FALKLANDS2.

## Limits

See [known limitations](../known-limitations.md#a-movie-scene-from-the-islands-and-the-people-feat-475).
