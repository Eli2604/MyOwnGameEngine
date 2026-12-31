# Story: storylines, movies in a story, conversations

**📖 Story** is the editor's mode for the game's storylines: a graph of scenes, moments, talks, movies and
endings joined by the player's choices, each with a condition on the world. A story also keeps its
**conversations**, the dialogue trees played when you talk to an agent. Part of the
[editor documentation](../editor-and-tools.md).

## The story graph

**📖 Story**, the mode beside Play, Edit world and the Rig (`?mode=story` opens it), draws the storylines as
a graph (`story/storyPage.js`): the start, **scenes** (a scenario and a place in it), **moments**, **talks**,
**movies** ([below](#movies-in-a-story)), **endings**, and between them the player's **choices**.

Drag the nodes; ✚ Connect and click two nodes for a choice; the bar counts the storylines from the start to
the endings. **▶ Run** (in the bar's second row; the storyline is the one picked in **📖 Story ▾**) plays it
from its start: the world's events go through it each frame (`story/runner.js`), the path taken lights up
in the graph, and an ending keeps the playthrough. The stories are kept in the browser; ⤓ Export / ⤒ Import
as JSON, and as library files (`*.story.json`, see [projects and files](projects-and-files.md)). A scene file can start a
storyline as it plays (`start.story`, FEAT-475; the [movie scene](../world/movie-scene.md) writes one).

**A choice's condition** (*When*):

- an **event** of the world (an agent killed, found by a dog, a crash, a door opened, the phoenix freed, a
  place reached…), so many times, of someone (name or unit). The city's events too: a riot started or
  dispersed, the police line formed, an arrest, you among the arrested, a burglary, the police called, a
  shop smashed or looted, tear gas;
- a place reached; a time in the node; a flag or a counter;
- a **character** by name, label or unit: `{ agent: 'Gate guard', state: 'dead' | 'down' | 'asleep' |
  'alive' | 'alerted' | 'fled' | 'joined' }`, read from the world now (`story.js` `agentState`). The statuses
  are defined once in `story/agentStatus.js` (`down`: wounded, knocked out, thrown, crawling; `asleep`: a
  man, a dog or an animal) and read there too by the face rig (`operator/faceAnim.js`: a sleeper's shut
  lids, a down man's pain) and the plain figure (`render/enemies.js`: lying asleep, the sleep and down mood
  lights);
- **talked to** a character: `{ met: 'Gate guard' }` (a talk with him ended, by name or unit; kept on the
  run and its path as `run.met`);
- an **object**: `{ object: 'Crate', state: 'present' | 'burning' | 'destroyed' | 'removed' | 'picked up' }`,
  an object of the 📦 Objects library or an item (a key, an extinguisher, a hose reel: by id, type, key or
  label, part of it too); `{ group }` a group of the 👥 Groups library;
- or all / any / not of these (JSON).

The side panel has a field for each (*A character*, *Talked to a character*, …).

### Conditions and actions across zones

In a scene of several zones (a world of places, the [movie scene](../world/movie-scene.md)), a group, character or
object condition can name the zone it reads: `{ group: 'Raiders', state: 'down', zone: 'Far coast' }`. The runner keeps
what each zone's world showed when it last ran (`story/zoneMemory.js`: the zone you are in each frame, and the running
neighbours given by the optional `worlds()` hook), so a condition met in one zone can take a choice when you are in
another. A choice's effects can name a zone too (`zone` on the effects): its world effects (an attitude, an object, a
riot) then wait until that zone runs (`splitAction`; at once in a running neighbour), while its message, scene load and
flags apply now. Without `zone` a condition reads the zone you are in, as before.

**A choice's effects** (*Then*): set flags and counters; load the next scene (and its place); show a
message; start a riot in the city (`riot: { size }`: main.js starts it once the city is there); set a
character's attitude (*Then set a character's attitude*: `agent` and `attitude` `join`, `pass`, `alarm` or
`attack`, on each living character it names, as a reply does: `dialogue.js` `applyAttitude`); put an object
of the 📦 Objects library there or take one out (`spawnObject`, `removeObject`); ride the view with what is in
the air (*Then follow*: `followCam: { target }`: your next shot by the bullet cam, the nearest thing in the
air, a grenade, a rocket, an arrow, a drone: `cinema/followCam.js`); or send you or an agent to train at a
place (*Then train*: the place, who, where, within how far, the disciplines, the nodes he came for, the
master: `train: { … }`, `ai/training.js` `trainForm` / `trainOfForm`; a name or label not known is left out
and said so); or set how two factions stand (`relation: { a, b, is }`, or a list: `is` `allied`, `neutral` or
`hostile`; two nations of src/files/rules/factions.json, or two of the armies' sides: from then on their ships and
teams fight or not, `ai/factions.js` `setRelation`, a `relation` event; the pirates stay hostile to all; FEAT-243).
The choice's side panel offers it as *Then set how two factions stand*: the two factions by their names (the
Factions pane's) and how they stand from then on (FEAT-268).

## The Factions pane

The Story's **Factions** pane (`src/story/factionsPane.js`, FEAT-268; a pane of its own, folding to its tab like the
properties) shows the factions of `src/files/rules/factions.json`: the nations ships sail under (their ensign drawn
small) and the armies' sides (their colour). A faction's name is changed in place, `×` takes it out (with its pairs),
**+ Faction** adds one (an army's side with a colour; a nation's flag rules are edited in the file). *How they stand
(at the start)* sets the relation of any two not listed (`relations.default`, hostile) and each listed pair (allied,
neutral, hostile, or the default); **+ Pair** lists two more. Every group of a scene belongs to one (the Groups
editor's *Faction*, [groups](groups.md#a-group)); the AI fights a hostile one, never an allied or neutral one
(`ai/sides.js` `hostile`). A story's choice changes a pair while the game runs (above).

The edits are kept in the browser (`localStorage` `fireSim.factions`: `ai/factions.js` `loadFactions` puts them in
place when the page loads, `saveFactions`, `resetFactions`); **💾 Save to the project** writes them into
`src/files/rules/factions.json` (WP-WOUNDSAVE: through the dev server, files/rulesToProject.js `saveFactionsToProject`,
`POST /__dev/rules`, as every rules file the editors change is saved; only its `factions` and `relations`, the file
in its own layout), the browser's copy then dropped. With no dev server it says so (run `npm run dev`) and the
edits stay in this browser; **⇩ Export** hands factions.json over, to put there; nothing is downloaded by itself
([one way to save everywhere](projects-and-files.md#saving-to-the-project-one-way-everywhere-wp-saveuniform)).
**↺ The file's** drops the edits. The file starts with one example alliance: Spain and France
allied (the Bourbon Family Compact of the 1780s, against Great Britain). The assistant reads and sets them too:
`listFactions`, `setFactions { faction, remove, pairs, save }` (`save: true` writes factions.json the same way once the
change is in place, or answers `notSaved` with no dev server).

## The board: menus, keys, zoom and pan

The Story's top bar keeps the story's file actions (New story, ⤓ Export, ⤒ Import, ▶ Run); the board's own actions
are on the board (`ui/contextMenu.js`, the one context menu any board or list can use; `story/boardOps.js` the
actions as plain functions):

- **right-click the board**: + Scene / Moment / Ending / Talk *here*, Paste, Select all, Fit view, 💬 Conversations…,
  Undo, Redo;
- **right-click a node**: ✚ Connect from here… (then click the node it leads to), ✎ Edit, Duplicate, Copy, Set as
  start (the Start leads there at once), ▶ Play from here (`editor.js`: the run begun at that node), 💬 Edit the
  conversation (a talk), Delete;
- **right-click a choice**: ✎ Edit condition and effects, ⇄ Reverse, Delete;
- **drag a node's ● handle** (shown on hover) to another node: a choice between them (a dashed line follows the
  mouse, the target lit);
- **keys** (not while typing, not under an overlay): Delete / Backspace the selection, Ctrl+D duplicate, Ctrl+A
  select all, Ctrl+C / Ctrl+V, Esc (a connection left, then the selection), Ctrl+Z / Ctrl+Y (Ctrl+Shift+Z): undo and
  redo, one step per action (a drag, a field changed, a menu action: `storyHistory`);
- Shift- or Ctrl-click selects more than one; they are dragged together;
- a hint line along the board's foot says what the mouse can do (and, connecting, where the choice goes).

**Zoom and pan** (`story/boardOps.js` `fitView`, `zoomView`, `panView`; `story/storyPage.js` its viewBox): the board
is **fitted** to the story (no node under the side panel, never larger than 1:1) until it is zoomed or panned; then
its view is kept per story while the page is open.

- **Zoom**: the wheel, about the mouse (the point under it stays); a trackpad's pinch (Ctrl+wheel) in finer steps;
  **+ / −**, **0** fits (*Zoom to fit*); the − % + ⤢ box at the board's lower right; the board's menu (Zoom to fit,
  in, out). 15 % to 300 %.
- **Pan**: drag the empty board (a click without a drag still clears the selection), the middle button or **Space**
  held anywhere (over nodes too), Shift+wheel across.
- **Box select**: **Shift+drag** on the empty board (Shift-click on a node still adds it): the nodes the box meets are
  added to the selection (`nodesInBox`). Ctrl-drag is free.
- **The minimap** (zoomed or panned only): the story's nodes and the part in view; click or drag in it to go there.
- Everything on the board works at any zoom: the menus' "here" (`boardAt`: the screen's matrix), a node dragged,
  drag-to-connect.

## Movies in a story

A **movie** node (**+ Movie here** in the board's menu; `story/story.js` `kind: 'movie'`) plays a movie at
that point: a film of the game (`film`: `story.js` `MOVIES`, the scenes that are films: `intro`
([the intro movie](films.md#the-intro-movie)), `officeMovie`, `spellHall`), or a sequence of the 🎬 Movie of
the place you are in (`sequence`: its name in the Movie panel; `cinema/director.js` `playMovie`). Its side
panel picks the movie and whether it **can be skipped** (`skip: false`: no skip button, Esc does nothing).

In Play the story **waits** there: the runner (`story/runner.js` `playMovie`) hands it to main.js
(`playStoryMovie`: a film's scene opened if it is not the one shown, then played by the film player; at its
end you walk where the film leaves you) on the first frame it can (in Play, nothing loading, no other film
playing). Its edges wait till it **ends or is skipped** (`story.js` `waiting`, `watched(run, how)`: `ended`,
`skipped`, or `missing` when it could not be played, and the story goes on); a choice *at once* then follows
it, and a choice's time in the node counts from the movie's end. The run's path keeps `{ movie, how }`, so a
replay goes through it; a movie node come to again plays again. Read back from a file or the browser's
store, a movie node is made sound (`normalizeNodes`: one film or one sequence, `skip` only when false). The
assistant's story tools take it (`addScriptStep` / `updateScriptStep` fields `film`, `sequence`, `skip`;
`listScriptEvents`' words list the films; `getScriptState` shows the movie playing).

## Conversations with agents

A story keeps its **conversations** (`story/dialogue.js`): dialogue trees of lines (said by him, by you or a
narrator) and under each line the player's **replies**, each leading to another line or ending the
conversation. A reply can be shown only when its condition holds (a flag, a counter such as gold ≥ 5, an
item, a reply said before, a conversation ended (`talked`), that you talked to a character (`met`), or
all / any / not of these) and has effects: flags and counters set in the story's run (for its choices to
test), an item he gives (and the flag `has_<item>`), a place he tells of (`knows_<place>`) and **his
attitude**: *join* (his side becomes yours), *pass* (neutral: he lets you by), *alarm* (he runs to look and
the alarm sounds), *attack* (he takes you for the enemy where you stand). A conversation goes with an agent
whose name or unit contains its `with` (`*` anyone), in a place if it names one.

In the graph, **+ Talk** adds a talk node: the conversation is open in Play while the story is there (or
anytime, if it says so). Its choices wait on `{ said: '<reply id>' }` (that reply chosen) or
`{ talked: '<conversation id>', ended: '<line id>' }` (it ended at that line; no line: however it ended);
`{ item }` tests a gift. Each reply makes a world event (`said`, and `talkEnded` at the end) that the story
takes as any other; its effects are kept in the playthrough, so a replay sets the same flags.

**💬 Conversations** opens the editor in an overlay (`story/conversationEditor.js`): the conversations, their
lines as an indented tree with the replies under each (where it leads, a new line, reorder, delete, the
condition and effects folded under it) and a **▶ Preview** played with the flags and counters you give it,
listing the events it makes.

In Play, walk up to him and press **E**: the dialogue box at the bottom of the screen (`story/dialogueBox.js`)
shows his line and your replies (click, **1–9**, or the gamepad as in the game menu; **Esc** walks away). The
world is all but held while you talk; he stops and faces you. When it ends his attitude goes into his AI
(`ai/sides.js` side, `ai/enemies.js` state).

## The example stories

An empty library starts with the example stories, their files the source (`public/examples/stories/`, listed in its
`index.json`; read by `story/examples.js` through files/exampleItems.js, FEAT-205; their ids stable, `example-gate`,
`example-riot`, `example-wreck`):

- **The castle gate**: the guard at the Fantasy castle's gate, talked past (with the smith's errand), bribed
  with the story's gold, asked for another way in (the postern) or fought.
- **Riots in the streets** (`riotStory`): a riot in the city, joined, helped against, a shop stood by, or
  slipped away from (*The city's police and riots* in
  [people-and-ai.md](../people/city-and-crowds.md#the-citys-police-and-riots)).
- **Castaway on Wreck Point** (`wreckStory`, `castaway-on-wreck-point.story.json`): a story of the Fantasy
  world that begins with the intro. Start → the movie *A passage on a frigate* (the intro, skippable) →
  *The beach at Wreck Point* (the intro's scene, place `wreck`: the movie already leaves you there) →
  *Alone on the sand* (8 s) → *Wreckage on the tideline* (15 s, the flag `salvaged`) → *Castaway* at
  nightfall (45 s), or *Taken by the sea* if you wade out and are swept away.

## Files

- `src/story/storyPage.js` (the mode), `story.js` (the model: nodes, choices, `MOVIES`, `agentState`,
  `normalizeNodes`), `runner.js` (the run), `agentStatus.js`, `dialogue.js`, `dialogueBox.js`,
  `conversationEditor.js`, `examples.js`, `factionsPane.js` (the Factions pane).
- The factions: `src/ai/factions.js`, `src/files/rules/factions.json`; tests `test/factions.test.js`,
  `test/factionsPane.test.js`.
- Effects into the world: `src/ai/training.js`, `src/ai/sides.js`, `src/ai/enemies.js`,
  `src/cinema/followCam.js`; main.js `playStoryMovie`.
- Data: `public/examples/stories/*.story.json`.
- Across zones: `src/story/zoneMemory.js` (the memory of each zone, `splitAction`).
- Tests: `test/story.test.js`, `test/storyAgents.test.js`, `test/storyMovie.test.js`, `test/dialogue.test.js`,
  `test/storyZones.test.js`.

## Limits

- The board's undo (`storyHistory`) lasts only while the page is open; the editor's whole-scene undo does not cover
  stories.
- Movie nodes are not played through in the browser here (the runner, the hooks and the story are tested in
  node: `test/storyMovie.test.js`). A sequence is the Movie of the place you are in when the node is reached
  (none by that name: `missing`, the story goes on). A film other than the intro ends where its own
  hand-over leaves you (the office raid's lab, the spell hall).
- A talk's own lines are in the dialogue box, not in the subtitles (which show the radio, shouts and your
  replies). The agents' lines are English only.

## History

- The storylines as a graph: [PLAN3 phase AA](../../plans/history/plan3-m-az.md#phase-aa--story-the-storylines-as-a-graph).
- Conversations with agents: [AF](../../plans/history/plan3-m-az.md#phase-af--conversations-with-agents-in-the-stories).
- Characters and objects in conditions, attitudes as effects: [GI](../../plans/history/plan3-ga-gq.md#phase-gi--the-story-works-with-characters-and-objects-their-properties-and-attitudes-storyprops).
- Training as an effect: [DG](../../plans/history/plan3-da-dn.md#phase-dg--crews-and-groups-by-their-skills-ships-damaged-piece-by-piece), [DI](../../plans/history/plan3-da-dn.md#phase-di--open-points-and-logic-bugs-after-dh); following what is in the air: [CV](../../plans/history/plan3-ca-cz.md#phase-cv--weapons-as-things-attachments-the-sniper-first-or-third-person-a-follow-camera).
- The board's menus: [FY](../../plans/history/plan3-fo-fz.md#phase-fy--panes-hidden-and-folding-the-story-boards-menus-panes); stories as library files: [FW](../../plans/history/plan3-fo-fz.md#phase-fw--library-files-the-rigs-agents-groups-objects-and-story-open-save-import-and-export-as-the-scene-does).
