# The editor, the panels and the tools

This page is the index of the editor's documentation. The editor is described per subject in
`docs/engine/editor/`, as it is now; its history is in [PLAN3](../plans/PLAN3.md) and in git. The sections that were
on this page are listed below under their old headings, so links and code comments that cite them still land here
and point on to the new place.

| File | What it covers |
|---|---|
| [The editor](editor/editor.md) | quick start, the top bar and its modules, the modes, Edit world (outliner, terrain areas, patrols), the layout of panes and trees |
| [Play](editor/play.md) | the play panel (scenarios, view, tools), deep links, the game menu, saved games, loading screen, showcase page, help, subtitles, profiler |
| [Projects and files](editor/projects-and-files.md) | projects, scene files, the examples, bakes, links, library files, version history |
| [Editor internals](editor/editor-internals.md) | the one editor stage, the DOM helpers, browser storage |
| [Films](editor/films.md) | film cameras, the movie of a place, the intro and office films, films as data, film looks, drawn tracks |
| [The Rig](editor/rig.md) | agents, squads, creatures, vehicles; the workbench and its sections |
| [Rig files](editor/rig-files.md) | every item's rig as a file: format, tuning, layout, routines, munitions |
| [Animation editor](editor/animation-editor.md) | clips edited and made, undo, bake to keys, motion view, soundtrack |
| [Vehicle parts](editor/vehicle-parts.md) | doors, panels, getting in and out (🚪 Parts) |
| [Groups](editor/groups.md) | the 👥 Groups module: squads, crews, herds, flocks |
| [The group behaviour graph](editor/group-behaviour-graph.md) | a group's behaviour as stages, triggers, conditions and acts; its test arena (WP-GROUPFLOW) |
| [Objects](editor/objects-editor.md) | the 📦 Objects module: modelling, materials, physics, LOD, the library |
| [Objects rigging](editor/objects-rigging.md) | parts for rigging, the motion map, rigged .glb |
| [Model library](editor/model-library.md) | models from real 3D files |
| [Story](editor/story.md) | storylines, the board, movies in a story, conversations |
| [Terrain tools](editor/terrain-tools.md) | the ground edited from above, brushes, routes, the reef |
| [Assistant](editor/assistant.md) | the 🤖 Ollama / MCP assistant and its tools |
| [Annotations](editor/annotations.md) | 📌 notes in the world |

What was dropped as out of date in the rewrite is listed in
[history/dropped-editor.md](../plans/history/dropped-editor.md).

## Where the old sections went

Each heading below is a section of the former single page (its anchor is kept).

## Quick start

Moved to [Quick start](editor/editor.md#quick-start).

## The editor: Play, Edit world, Rig, Story, Terrain

Moved to [The editor: the top bar, the modes, Edit world](editor/editor.md).

### Film cameras and the in-game movie

Moved to [Films › film cameras and the movie of a place](editor/films.md#film-cameras).

### The intro movie (src/intro/)

Moved to [Films › the intro movie (now `src/cinema/`; `src/intro/` is gone)](editor/films.md#the-intro-movie).

### The office raid: the second film

Moved to [Films › the office raid](editor/films.md#the-office-raid).

### Films scripted in the editor: the film pane and the script track (PLAN3 DO)

Moved to [Films › films scripted as data](editor/films.md#films-scripted-as-data-the-script-track-and-the-film-pane).

### Film looks, drawn styles and lens effects (PLAN3 EL)

Moved to [Films › film looks](editor/films.md#film-looks).

## Drawn tracks: patrols, rounds, routes, a film of a route

Moved to [Films › drawn tracks](editor/films.md#drawn-tracks-patrols-rounds-routes-a-film-of-a-route).

## Using it

Moved to [Play › the play panel (scenarios, view, tools)](editor/play.md#the-play-panel).

## The game menu (Play)

Moved to [Play › the game menu](editor/play.md#the-game-menu).

### Saved games

Moved to [Play › saved games](editor/play.md#saved-games).

### The showcase in one page; the page let go when you leave

Moved to [Play › the showcase in one page](editor/play.md#the-showcase-in-one-page).

### Help: the how-to for the showcase, the editor and the game (PLAN3 DN)

Moved to [Play › help](editor/play.md#help).

### Subtitles, the profiler

Moved to [Play › subtitles and the profiler](editor/play.md#subtitles-and-the-profiler).

### Projects and scene files: new, open, save, save as, bake (PLAN3 DH, EP)

Moved to [Projects, scene files and bakes](editor/projects-and-files.md).

### Library files: an agent, a group, an object, a story as a file (PLAN3 FW)

Moved to [Projects and files › library files](editor/projects-and-files.md#library-files-an-agent-a-group-an-object-a-story-as-a-file).

### Scene version history

Moved to [Projects and files › scene version history](editor/projects-and-files.md#scene-version-history).

### Files to keep on a shared page

Moved to [Projects and files › files to keep on a shared page](editor/projects-and-files.md#files-to-keep-on-a-shared-page).

### The panels' DOM helpers (src/ui/dom.js; PLAN3 EH)

Moved to [Editor internals › DOM helpers](editor/editor-internals.md#the-panels-dom-helpers-srcuidomjs).

### Browser storage (src/ui/store.js; PLAN3 EH)

Moved to [Editor internals › browser storage](editor/editor-internals.md#browser-storage-srcuistorejs).

### The editor's one stage (src/render/stage.js; PLAN3 EJ)

Moved to [Editor internals › the one stage](editor/editor-internals.md#the-editors-one-stage-srcrenderstagejs).

## Agents and squads (the Rig)

Moved to [The Rig: agents, squads, creatures and vehicles](editor/rig.md).

### The Rig workbench: one way for every kind (FEAT-170, 172, 173, 174, 179)

Moved to [Rig › the workbench](editor/rig.md#the-workbench-one-way-for-every-kind).

### Rig files: every item's rig as a file (PLAN3 GR, FEAT-171, 175, 176)

Moved to [Rig files](editor/rig-files.md).

### Layout: where things are on it (PLAN3 HH, R3)

Moved to [Rig files › layout](editor/rig-files.md#layout-where-things-are-on-it).

### Routines: what it does by itself (PLAN3 HH, R4)

Moved to [Rig files › routines](editor/rig-files.md#routines-what-it-does-by-itself).

### Munitions: what it fires, as data (PLAN3 HH, R5)

Moved to [Rig files › munitions](editor/rig-files.md#munitions-what-it-fires-as-data).

### The editor's layout

Moved to [The editor › the layout](editor/editor.md#the-layout-one-rule-for-every-module).

### Panes hidden and reinstated (PLAN3 FY)

Moved to [The editor › panes hidden and reinstated](editor/editor.md#panes-hidden-and-reinstated).

### Folding in lists and hierarchies (PLAN3 FY)

Moved to [The editor › folding in lists and trees](editor/editor.md#folding-in-lists-and-trees).

### The Story board's menus (PLAN3 FY)

Moved to [Story › the board](editor/story.md#the-board-menus-keys-zoom-and-pan).

### The Groups: speed, the camera, members by drag and drop (PLAN3 FY)

Moved to [Groups › the module](editor/groups.md#the-module-stage-and-panels).

### Panes resized and moved (PLAN3 GA)

Moved to [The editor › panes resized and moved](editor/editor.md#panes-resized-and-moved).

### The Story board's zoom and pan (PLAN3 GA)

Moved to [Story › the board (zoom and pan)](editor/story.md#the-board-menus-keys-zoom-and-pan).

### Groups: members moved on the stage, the first pick (PLAN3 GA)

Moved to [Groups › the module (the outliner menu: [the editor](editor/editor.md#the-outliner))](editor/groups.md#the-module-stage-and-panels).

### The animation editor (✏️ Edit on a clip)

Moved to [Animation editor](editor/animation-editor.md#the-animation-editor-️-edit-on-a-clip).

### New animations (+ New animation)

Moved to [Animation editor › new animations](editor/animation-editor.md#new-animations--new-animation).

### Editing any clip in the Rig (the transport, the Clips folder, Save / Save as)

Moved to [Animation editor › editing any clip](editor/animation-editor.md#editing-any-clip-in-the-rig).

### Undo and redo, and the keys several at once

Moved to [Animation editor › undo and redo](editor/animation-editor.md#undo-redo-and-keys-several-at-once).

### The whole motion: the base line, and Bake to keys

Moved to [Animation editor › the base line](editor/animation-editor.md#the-base-line-and-bake-to-keys).

### Into the project's data (src/files/clips.js)

Moved to [Animation editor › into the project's data](editor/animation-editor.md#into-the-projects-data-srcfilesclipsjs).

### Where the overrides are played

Moved to [Animation editor › where the overrides are played](editor/animation-editor.md#where-the-overrides-are-played).

### Seeing the moves: the skeleton and the flow (rig/motionViz.js)

Moved to [Animation editor › seeing the moves](editor/animation-editor.md#seeing-the-moves-the-skeleton-and-the-flow-rigmotionvizjs).

### The soundtrack of a clip (🔊: editor/soundtrackPanel.js, audio/cues.js)

Moved to [Animation editor › the soundtrack](editor/animation-editor.md#the-soundtrack-of-a-clip--editorsoundtrackpaneljs-audiocuesjs).

### Vehicle parts, doors and getting in and out (🚪 Parts: rig/partsRig.js, rig/rigParts.js)

Moved to [Vehicle parts](editor/vehicle-parts.md).

## Groups (the 👥 Groups module)

Moved to [Groups](editor/groups.md).

## Objects (the 📦 Objects module)

Moved to [Objects (and [objects rigging](editor/objects-rigging.md))](editor/objects-editor.md).

## Models from real 3D files (the model library)

Moved to [The model library](editor/model-library.md).

## Story (the storylines)

Moved to [Story](editor/story.md).

### Movies in a story

Moved to [Story › movies in a story](editor/story.md#movies-in-a-story).

### Conversations with agents

Moved to [Story › conversations](editor/story.md#conversations-with-agents).

## Terrain (the ground from above)

Moved to [Terrain tools](editor/terrain-tools.md).

### A reef painted under water (PLAN3 HG)

Moved to [Terrain tools › a reef](editor/terrain-tools.md#a-reef-painted-under-water).

## The AI assistant (🤖 Assistant: Ollama and MCP; PLAN3 FM)

Moved to [The AI assistant](editor/assistant.md).

### Annotations (📌 Note; PLAN3 FN)

Moved to [Annotations](editor/annotations.md).

## Known limits

Each page lists its own limits in a *Limits* section:

- [the editor (undo, hide / show)](editor/editor.md#limits)
- [saved games, gamepad, localisation, subtitles, colour-blind palettes](editor/play.md#limits)
- [the intro movie, film cameras](editor/films.md#limits)
- [the rigged parts](editor/vehicle-parts.md#limits)
- [clip cues, undo](editor/animation-editor.md#limits)
- [models from real 3D files](editor/model-library.md#limits)
- [the Rig](editor/rig.md#limits)
- [the Story](editor/story.md#limits)
- [the Terrain mode's undo](editor/terrain-tools.md#limits)
- [the assistant](editor/assistant.md#limits)
- [annotations](editor/annotations.md#limits)
