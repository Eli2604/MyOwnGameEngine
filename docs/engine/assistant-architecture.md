# The AI assistant, motion capture and model generation: architecture

How the editor's AI assistant (PLAN3 FM, built), spatial annotations (PLAN3 FN, built), motion capture from video
([FEAT-3](../plans/PLAN.md#feat-3)) and 3D model generation ([FEAT-4](../plans/PLAN.md#feat-4)) fit together, and which open-source parts they use. The rule
for every piece: the engine's own code stays in the browser with no new npm dependencies; anything that
needs a big GPU runs outside the engine as a separate service and is reached through the assistant's tool
table, never linked into the engine.

Brought up to date on 2026-12-23 (the src/ layout by subsystem, [src-layout.md](src-layout.md); the files as the
source, [scripts.md](scripts.md)). The user's guide to the pane is [editor/assistant.md](editor/assistant.md); the
local models measured are in [local-ai-benchmark.md](../local-ai-benchmark.md) and their Continue setup in
[local-ai-continue.md](../local-ai-continue.md).

## The assistant as it is now

| Part | Where | What it does |
|---|---|---|
| The tool table | `src/editor/assistantTools.js` (`TOOLS`, `TOOL_GROUPS`, `pickToolGroups`, `moreToolsTool`) | 168 tools in 24 groups: what the pane's model, Continue and any MCP client all see |
| The methods and plans behind it | `assistantApi.js` (base: read, view, preview → apply), `assistantStudio.js` (a scene, people and a movie from nothing), `assistantAuthoring.js` (face and groom brushes, garments, clip keys, groups, materials), `assistantScripts.js` (film scripts, stories, conversations), `assistantObjects.js` (📦 Objects), `assistantSceneTools.js` (rivers, lights, VFX, rig events and layouts), `assistantWorld.js` (floor plans, maps), `assistantGenerate.js` (photo → model, point cloud, mocap, house), `assistantRigTools.js` ("rig this", the camera moved: [FEAT-7](#rigging-clip-keys-camera-moves-and-streamed-replies-feat-7)), `assistantLipsync.js`, `assistantSpeech.js`, `assistantLibrary.js` (library files), `src/logic/logicTools.js` (game logic) | Each a set of reads and plans mixed into `AssistantApi`; an edit is previewed (a ghost in the view, `assistantGhost.js`) and applied as one undo step |
| The pane | `assistantPane.js`, `assistantOllama.js`, `assistantIntent.js` (the router), `assistantRemote.js` (the opt-in online fallback) | Chat, the router's plan tree, a card per subtask with its telemetry, local fallbacks, then an online model if allowed; the reply streamed as it comes, ■ Stop keeps what came (`assistantStream.js`) |
| The bridge | `scripts/mcp-server.mjs` (stdio MCP server, 127.0.0.1 + token) and `src/editor/assistantBridge.js` (the page's end) | Any MCP client (Claude Code, Claude Desktop, ollmcp, Open WebUI, Continue) drives the open editor; resources `engine://scene`, `engine://selection`, `engine://film-script`, `engine://annotations`, `engine://help/{topic}` |
| Helpers | `scripts/intent-router.mjs` (Continue's `/route-task`), `scripts/toolTokens.mjs` (a group's size in a model's tokens), `scripts/mcp-showcase.mjs` and `mcp-showcase-stages.mjs` (the MCP test drive), `scripts/mcp-script-check.mjs` | Routing, measuring and checking the tools outside the page |

### The groups and their size (the tool-size budget)

Every request carries its tools' definitions, and all 172 are ~44 700 tokens (`node scripts/mcp-server.mjs --sizes`,
the tools/list JSON at ~4 characters a token, 2026-12-23): more than a local model's whole window. So a local model
gets `look` plus the groups its words call for (`pickToolGroups`), and asks for more with `moreTools`; the bridge
takes `--tools <groups>` and offers `loadTools` / `unloadTools`.

| Group | Tools | ~Tokens | For |
|---|---|---|---|
| look | 9 | 1 040 | the scene, the selection, types, materials, help, a screenshot |
| scene | 9 | 1 400 | place, move, change, delete; apply or discard; undo, redo |
| lights | 3 | 1 270 | add, change, key a light |
| world | 8 | 1 210 | weather, time, play and pause, who is there |
| terrain | 11 | 2 950 | paint, rivers, reefs, dunes, lava, ivy, forests, a route's waypoint props |
| vfx | 3 | 740 | the Rig's particle effects |
| speech | 7 | 2 080 | speech lines with an emotion's voice |
| files | 7 | 1 310 | scenes, examples, library files in and out |
| notes | 5 | 1 050 | the annotations |
| agents | 12 | 2 130 | the agents: kit, body, voice, skills, looks |
| body | 6 | 2 860 | body design, body and face sculpt (with a teeth and a tongue set), groom, splats |
| clothes | 5 | 1 660 | dress, garments, kit items |
| animation | 10 | 2 375 | clips (`keyClip`'s `setKeys`: a whole motion at once, within the joints' limits); a rig item's events and its detail (`getRigEvents`, `editRigDetail`) |
| layout | 2 | 660 | a rig's or building's layout (`getRigLayout`, `editRigLayout`) |
| groups | 4 | 1 060 | 👥 groups: make, change, place (with a home area), delete |
| materials | 4 | 1 220 | the material library |
| generate | 10 | 2 118 | photo → model, point cloud, mocap clip, house, wind sway, "rig this" (`rigModel`) |
| worldbuild | 6 | 1 380 | a house from a floor plan, terrain from a map |
| lipsync | 6 | 980 | face capture onto a head |
| objects | 8 | 2 550 | 📦 Objects: mesh, booleans, UV, remesh |
| objectParts | 9 | 3 140 | 📦 Objects: pieces, textures, layers, physics, rig role |
| movie | 10 | 2 864 | the film script, shots, cameras, the view's camera moved (`moveCamera`), record |
| logic | 7 | 1 180 | game rules and JavaScript game scripts |
| tuning | 2 | 373 | a rig file's numbers (`getRigTuning`, `setRigTuning`) |
| transport | 7 | 1 477 | routes of any kind with named stations, lines and timetables, departures; a road's traffic, the city's life ([transport](world/transport.md#the-assistants-tools)) |
| scripts | 16 | 6 350 | steps and events of films, stories, conversations; play, fire an event |

The scripts group is the largest; splitting it is [FEAT-161](../plans/PLAN.md#feat-161). The numbers counted by a
real model's tokenizer are [FEAT-160](../plans/PLAN.md#feat-160).

### What it authors, and where it lands

The engine's content is files, not code ([FEAT-200](../plans/PLAN.md#feat-200); the one-off generators retired to
git, [scripts.md](scripts.md)). The assistant's edits write the same files a person does:

| It makes or changes | Tools | Saved in | Engine page |
|---|---|---|---|
| A scene: objects, weather, time, lights, terrain | `placeObject`, `setParams`, `setWeather`, `addLight`, `paintTerrain`, `placeForest`, `paintRiver`, `exportScene` | the scene file (`public/examples/scenes/<id>/`, or the project folder) | [projects and files](editor/projects-and-files.md) |
| A library object: mesh, pieces, materials, physics | `editMesh`, `splitObject`, `setObjectPieces`, `setMaterialLayers`, `setObjectPhysics`, `modelFromPhoto` | `public/library/objects/<id>/entry.json` | [Objects editor](editor/objects-editor.md), [model library](editor/model-library.md) |
| A rig's layout, events and detail | `editRigLayout`, `editRigEvents`, `editRigDetail` | `public/examples/rigs/*.rig.json` | [rig files](editor/rig-files.md) |
| A person: body, face (teeth and tongue sets), groom, garments, kit, voice, skills | `designBody`, `sculptFace` (`teeth`, `tongue`), `groomBrush`, `editGarment`, `setAgentKit`, `setAgentVoice`, `setAgentSkills` | the agent file (`public/examples/agents/`) | [hair and faces](people/hair-and-faces.md), [clothes and kit](people/clothes-and-kit.md) |
| A group with its formation, behaviour and home | `makeGroup`, `editGroup`, `placeGroup` (`home`: a terrain area, `setup`), `setHomeSetup` (a campfire or a military camp round its rally point) | the group file (`public/examples/groups/`), the scene | [groups](editor/groups.md) |
| A story, a conversation, a film script | `createScript`, `addScriptStep`, `setScriptEvent`, `editFilmScript`, `addShot`, `keyCamera` | the story file, the scene's film | [story](editor/story.md), [films](editor/films.md) |
| Game logic | the `logic` group | the scene's `logic` | [game logic](editor/game-logic.md) |
| A clip | `makeClip`, `keyClip` (`setKeys`), `clipFromVideo` | the clip library | [animation editor](editor/animation-editor.md) |
| A library object's skeleton and skin weights | `rigModel` ("rig this"), `objectMotion` | `public/library/objects/<id>/entry.json` (its `rig`) | [rigging an object](editor/objects-rigging.md) |

**What it reads:** the scene (`getScene`, `describe`, `groundAt`, `screenshot`), the selection, the library's types
and materials, the looks' options (`listLooks`: face sliders, teeth and tongue sets, garment templates), the
annotations and what they point at, the help pages, the film script, a rig's layout and events, the examples of each
kind. Not yet: the terrain layer's water paths and their structures (Terrain › Water paths, drawn by hand; the tool is
[FEAT-235](../plans/PLAN.md#feat-235) W4), the drawn railways and routes as data beyond a waypoint's props.

**Where to see it:** `node scripts/mcp-showcase.mjs` is the MCP test drive (a scene, a person and a team built by an
MCP client, and their teaser); the editor's own cards on the showcase page (`showcase.html`, "The editor and the
game") open the Files, Rig, Objects, Story and Terrain modules the tools drive; the faces lab (`human.html?teeth=pirate&tongueSet=snake&tongueMotion=flick`)
shows what `sculptFace`'s `teeth` and `tongue` choose.

What should stay true when tools are added: a small local model's window holds `look` plus one or two groups beside
the question, so a new group is kept to roughly 2 000 tokens and gets its own words in `GROUP_WORDS`.

## Intent routing and subtask budgets

Both agents perform a cheap intent pass before a detailed agent turn. One small router model classifies
one request and splits it into bounded subtasks; each subtask gets only its own model, its own tool set
and (for the editor agent) live progress telemetry.

```mermaid
flowchart LR
  Q["User request"] --> R["Cheap router model<br/>intent + split (max 6 subtasks)"]
  R --> CTX["context<br/>codebase context: find and read"]
  R --> IMP["implementation / coding<br/>change code"]
  R --> REV["review<br/>check diff and tests"]
  R --> RES["research<br/>docs and web facts"]
  R --> BRW["browser<br/>pages, clicks, screenshots"]
  R --> HST["hosting<br/>deploy and publish"]
  R --> EDT["editor / objects<br/>task model + small tool group"]
  R --> GEN["generation / animation<br/>model + GPU service"]
  CTX --> OUT["Editor: preview + Apply<br/>Continue: result or handover"]
  IMP --> OUT
  REV --> OUT
  RES --> OUT
  BRW --> OUT
  HST --> OUT
  EDT --> OUT
  GEN --> OUT
```

### The editor pane's agent (automatic model fallback)

The pane runs the router and the subtasks itself, so it can retry a crashed subtask on another model
without user input:

```mermaid
flowchart TD
  U["User request"] --> RC["Router card (depth 0)<br/>model, prompt, timer, tokens/s, CPU/GPU"]
  RC --> PL["Plan tree written to the log<br/>role → task model per subtask"]
  PL --> S1["Subtask card (depth 1)<br/>model = taskModels[role]"]
  S1 --> RUN{"Model run\ntool loop"}
  RUN -->|"OK"| DONE["Card done: prompt tok/s, gen tok/s,\nelapsed time, CPU/GPU share from /api/ps"]
  RUN -->|"crash"| CL["classifyFailure(error)"]
  CL -->|"context overflow,\ntools, server, model"| NEXT["Next choice from escalationChain:<br/>local fallback models, then<br/>online OpenAI-compatible model"]
  NEXT -->|"shorter conversation:<br/>system prompt + this subtask only"| RUN
  CL -->|"connection error or\nno choice left"| FAIL["Card failed + advice<br/>(add a fallback in the pane)"]
```

- **Telemetry per agent card**: the prompt text, role, model, elapsed time (updating every 0.5 s),
  prompt and generation tokens/s from Ollama's timing fields, and CPU/GPU share polled from
  `/api/ps` (`size_vram / size`). The hierarchy is visible in the cards (router at depth 0, subtasks
  indented at depth 1) and in the plan tree before the subtasks start.
- **Crash detection**: `classifyFailure()` in `assistantOllama.js` sorts an error into `context`,
  `tools`, `server`, `model`, `connection` or `unknown`. Context overflow (and tool, server and model
  errors) set `retryOtherModel`; connection errors stop the run.
- **Escalation**: the pane tries the local fallback models in the **Fallbacks** field in order, then
  the **Online fallback** (an OpenAI-compatible endpoint such as OpenRouter for Claude, with its URL,
  model and key, off by default). The online path sends prompts off the machine only after the user
  ticks the allow box. A retry uses a short conversation (system prompt plus the current subtask) so
  the larger window is not filled by the old history again.
- **Split roles**: codebase context, implementation, review, research, browser use and hosting are
  separate roles beside the editor's own (editor, objects, generation, animation, annotations,
  coding). Each role maps to a task model through the Task-specific models JSON in the pane and to
  the tool groups the router returns.
- Attachments, the active navigation pane, open object and annotations are passed as context to
  every subtask.

### Continue's agent (`/route-task`)

Continue cannot change the model inside a running agent turn. The router still splits the work and
names the model for each subtask; when the named model is not the one selected, the agent stops and
hands over to the user's model menu (including paid models such as Claude Opus 5.5).

```mermaid
sequenceDiagram
  participant U as User
  participant C as Continue agent
  participant R as intent-router.mjs
  participant M as Router model
  participant T as Task model (selected)
  U->>C: /route-task + request
  C->>R: npm run intent-route -- "request"
  R->>M: classify + split (max 6 subtasks)
  M-->>R: JSON roles, taskModels, engineGroups
  Note over R: If the router model fails,<br/>tries routerFallbacks, then a word fallback
  R-->>C: plan (intent, role, model, groups)
  C->>T: bounded subtask (reads, edits, test)
  T-->>C: result
  alt Context overflow or model crash
    C->>C: write .continue/handoff.md
    C-->>U: switch to 40k or Claude Opus 5.5, then /resume
  end
```

- Continue uses `npm run intent-route -- "task"` or `/route-task` and
  [.continue/intent-router.json](../../.continue/intent-router.json) for the cheap classification and
  model/tool mapping. `routerFallbacks` lists local router models to try if `routerModel` fails.
- A route that names a stronger model is handed over explicitly and the user switches in the model
  menu. A context overflow error is a stop-and-handover signal, not a retry: the handover says
  **Needs: more memory** (Qwen3 Coder 30B - 40k) or **a stronger model** (Claude Opus 5.5 - online).
- Small tools and short messages are mandatory. A code subtask never receives the full engine table; an
  Objects subtask never receives the whole scene/world table. A handover contains done, found, next and
  needs, then starts a fresh Continue chat.
- For the editor pane's own agent, see `docs/local-ai-continue.md` for the Continue settings and
  `src/editor/assistantPane.js` for the cards and fallback fields.

## Rigging, clip keys, camera moves and streamed replies (FEAT-7)

- **"Rig this"** (`rigModel`, the generate group; `src/editor/assistantRigTools.js`, `src/objects/rigTemplate.js`): a
  📦 library object (named, the one open in 📦 Objects, or the one selected in the world) gets a skeleton template:
  a person (`objects/humanFit.js` `fitHuman`: its landmarks from its shape) when it stands at least `humanTall`
  (1.4) times as high as it is across, else a four-legged animal (`objects/rigFit.js` `fitQuadruped`); `kind`
  forces one. Its skin weights by distance to the bones (`humanWeights`, `rigWeights`). The fit is checked (each
  bone inside the mesh's bounds, each vertex's weights summing to 1: `check`, and a `note` when not), kept on its
  entry as 📦 Objects' 🦴 Prepare for the Rig keeps it (`objects/motionEdit.js` `rigObject`), and opened in the Rig
  (`open: false`: not). Done when called; `objectMotion { rig: 'none' }` takes it off.
- **A clip's poses from a description** (`keyClip` op `setKeys`, `src/rig/clipKeys.js`): the model turns "wave the
  right hand twice over 2 s" into keys `[{ bone, t, rot: [x°, y°, z°] }]` on a clip of its own (`makeClip`: a copy
  or blank, applied first). A bone the clip has not is refused, naming the bones there are; a time outside the
  clip is refused; each turn is clamped into its joint's limits (`src/files/rules/assistRig.json` `limits`, degrees
  per axis over the base pose) and the answer lists what was clamped. One undo step. `setKey` is clamped the same.
- **Emotions keyed** (WP-EMOKEYS): `keyClip`'s `setKeys` also takes face keys `{ t, emotion, amount, for, side }` (an
  emotion not in the table is refused; `deleteEmotion` takes one off at t; `getClip` lists them). `editFilmScript` and
  `addScriptStep` take the film action `feel`, and the logic group's rules the world action `{ agent, feel, for }`:
  [emotions keyed](people/hair-and-faces.md#emotions-keyed-over-time-wp-emokeys). Each group's size ceiling in
  test/assistantMcpLoad.test.js is raised by what was added (about 45 in all).
- **The camera** (`moveCamera`, the movie group; `src/editor/cameraMove.js`): `to` (position, target), `orbit` (yaw,
  pitch in degrees round what it looks at; distance), `dolly` (by m in, − out; or distance), `frame` (an object id,
  or the selected one, whole: the editor's ⌖ Focus), at once or over `seconds` (eased); the world's camera in Play
  and Edit, the stage's in the Rig. A new move stops the one playing. `setCamera` still places it at once.
- **Streamed replies**: the pane asks Ollama (`/api/chat`, `stream: true`: a JSON object a line) and the online
  fallback (`/chat/completions`, server-sent events) to stream; `src/editor/assistantStream.js` puts the reply
  together (its words, a tool call's arguments in pieces) and the pane shows its words in one bubble as they come.
  ■ Stop ends the read at once and keeps what came. The setting `stream: false` (the pane's stored settings) goes
  back to whole replies. The MCP bridge's clients (Claude Code, Continue…) stream on their own side.

Left: the joint limits are per-axis Euler gates, not the ragdoll's cones and hinges (`operator/jointLimits.js`);
the template is a person or a four-legged animal (an octopus or a pivots rig through the Objects' 🦴 Prepare for the
Rig, or `objectMotion`); weights by distance, not by heat diffusion; a model's own scene object (not a library
object) is not rigged; a pane checkbox for streaming; a camera move as a keyed film shot is `keyCamera`.

## Object-to-rig workflow (FEAT-181)

Every source is an object first:

```text
image / primitive / SDF / scan
  -> mesh
  -> object and named regions
  -> independent subobjects
  -> per-part materials and physics
  -> skeleton, skin weights, groom and hit zones
  -> rig or group
  -> place in the world
```

- The 📦 Objects module can split the picked mesh regions or every region into independent library objects.
  Each subobject links back to its parent and keeps its own mesh, sim material, visual region, collision,
  mass, role, hit response, wind, rig and groom data.
- Opening a subobject uses the same Objects/Physics UI as the parent. The agent uses `splitObject`,
  `setObjectPhysics`, `getObject`, mesh, material and rig tools on the named library object.
- Regions describe the mesh for editing and materials. Subobjects describe movable, independently physical
  and riggable pieces. One should not be used as a replacement for the other.
- A parent may remain the complete assembled model while its children are moved, animated or detached by the
  rig, group or damage system.
- Hit zones are physical model data, not Rig-only UI state. They are stored on the object or subobject entry,
  linked to a named region/submodel and define shape, location, damage multiplier, hit points and effects.

## The whole picture

```mermaid
flowchart LR
  subgraph Page["Editor page (browser)"]
    Tools["assistantTools.js<br/>one tool table<br/>read / view / edit"]
    Api["assistantApi.js<br/>preview → apply<br/>one undo step"]
    Pane["🤖 Assistant pane<br/>chat, Apply / Discard"]
    Notes["Annotations (PLAN3 FN)<br/>pinned notes, kept with the scene"]
    Mocap["Motion capture (FEAT-3)<br/>MediaPipe Pose Landmarker"]
    Lib["Model library<br/>imported models"]
    Editor["Editor commands<br/>scene, Rig, terrain, film, undo"]
  end

  subgraph Local["This machine"]
    Ollama["Ollama<br/>127.0.0.1:11434"]
    Bridge["scripts/mcp-server.mjs<br/>MCP over stdio<br/>127.0.0.1 + token"]
    Client["MCP client<br/>Claude Code, Claude Desktop,<br/>ollmcp, Open WebUI"]
  end

  subgraph GPU["GPU service (optional: local 24 GB NVIDIA, or a rented GPU server when allowed)"]
    Trellis["TRELLIS.2 (MIT)<br/>image → mesh + PBR<br/>mesh + image → texture"]
    UniRig["UniRig (MIT)<br/>mesh → skeleton"]
    T2I["text → image model<br/>(licence to be chosen)"]
  end

  Pane -- "tool calls" --> Tools
  Pane <-- "/api/chat" --> Ollama
  Client <-- "stdio JSON-RPC" --> Bridge
  Bridge <-- "SSE + POST, token" --> Tools
  Tools --> Api --> Editor
  Tools --> Notes
  Tools --> Mocap
  Tools --> Lib
  Lib -- "generateModel (FEAT-4)" --> GPU
  T2I --> Trellis --> UniRig
  UniRig -- "rigged GLB" --> Lib
```

- **One tool table** (src/editor/assistantTools.js) is what Ollama, an MCP client and the pane all see.
  Every edit is previewed first and applied as one undo step (src/editor/assistantApi.js).
- **The bridge** (scripts/mcp-server.mjs) only listens on 127.0.0.1, needs the token it prints, and
  refuses other hosts and origins; nothing leaves the machine unless the user points a tool at a GPU
  service of their own. A rented GPU server (Thunder Compute or another) is such a service: the
  Objects panel's **Allow a rented GPU server** box lets `modelFromPhoto` use an https TRELLIS
  server, and the pane's **Online / GPU endpoint** lets a task role run Qwen there first
  (`online:<model>`); [gpu-offload.md](gpu-offload.md) has the architecture, setup and the Thunder
  Compute MCP server.
- **Groups for a small model** (TOOL_GROUPS; PLAN3 GG): every request carries its tools, so a local model gets a few
  groups. The editor pane picks them from the question's words (`pickToolGroups`) and the model asks for more with
  `moreTools`; the bridge takes `--tools <groups>` and, with a subset, offers `loadTools` / `unloadTools`, which change
  the list while connected and send `notifications/tools/list_changed` (`--no-load` for a client that lists its tools
  only when it connects, as Continue does). `node scripts/mcp-server.mjs --sizes` prints each group's size (its
  tools/list JSON, ~4 characters a token).
- **The table's parts**: the base tools (assistantApi.js), the studio (assistantStudio.js, PLAN3 FR: a scene and
  people from nothing, a movie), the authoring tools (assistantAuthoring.js, PLAN3 FT: face and groom brushes,
  garment patterns, clip keys, base sculpts, groups, the material library) and the script tools
  (assistantScripts.js, PLAN3 FT); each a set of methods (read, view) and plans (edit) mixed into AssistantApi. An
  edit's library (its own undo entry) is named per tool, or chosen by its arguments (a story's or a film's).

## Scripts, steps and events through the tools (PLAN3 FT)

```mermaid
flowchart LR
  Client["MCP client / Ollama"] -- "listScripts, getScript,<br/>listScriptEvents" --> Read
  Client -- "create/update/deleteScript,<br/>add/update/delete/moveScriptStep,<br/>set/deleteScriptEvent" --> Edit
  Client -- "playScript, fireEvent,<br/>chooseReply, getScriptState" --> Run
  subgraph Page["Editor page"]
    Read["reads (copies)"]
    Edit["edits: previewed,<br/>one undo step"]
    Run["play"]
  end
  Edit --> Film["film: place.movie.sequences[k].script<br/>sceneFilm: scene.film<br/>(cinema/filmScript.js; the scene)"]
  Edit --> Story["story, conversation:<br/>the Story library<br/>(story/story.js, story/dialogue.js)"]
  Run --> SP["ScriptPlayer from a beat<br/>(or the director with cameras,<br/>the intro's player)"]
  Run --> SR["StoryRunner from a node;<br/>a talk opened"]
  SP -- "cues wait on" --> Ev["the world's events<br/>(sim/events.js)"]
  SR -- "edges wait on" --> Ev
  Run -- "fireEvent" --> Ev
```

- A script's **steps**: a film's beats, their cues and the cues' actions; a story's nodes; a conversation's lines and
  replies. Its **events**: what it waits on (a beat's end condition, a cue's trigger, the marks a film sets on the
  world's events; a story's edges and their conditions; a reply's condition) and what it fires (a film's marks, flags,
  sounds, effects; a story's actions and flags; a conversation's said and talkEnded). `listScriptEvents` lists both
  with the words each takes.
- Group behaviours are a group's fields (editGroup), not scripts; sim/acts.js's acts are code.

## Spatial annotations (PLAN3 FN): built in the engine

```mermaid
flowchart TD
  User["User: 📌 Note tool, the list<br/>(object, terrain spot; rig part,<br/>clip or film moment)"] -- "changeNotes:<br/>one undo step" --> Note
  AI["Assistant: listAnnotations, getAnnotation,<br/>addAnnotation, replyToAnnotation,<br/>resolveAnnotation (previewed)"] -- "apply:<br/>one undo step" --> Note
  Note["scene.annotations (editor/annotations.js)<br/>{ id, target {kind, ref, offset}, position, text,<br/>sketch, author: user | assistant,<br/>status: open | question | done, thread }"] --> Scene["Scene file<br/>(saved with the project)"]
  Note --> View["Drawn in the view (annotationsUi.js)<br/>pin + label, sized by distance,<br/>hidden far off, faint behind walls"]
  Note --> Ctx["Assistant context<br/>the note + what it points at<br/>(id, type, position, selection)"]
  Ctx -- "system prompt (Ollama)<br/>engine://annotations (MCP)" --> AI
```

- Built in the engine: it is small, and needs the editor's selection, undo and scene file, which an
  outside library would duplicate. As built ([editor/annotations.md](editor/annotations.md)): an object's note names it
  by a `uid` kept on its node and follows it; the notes' edits are undo entries of their own (the world not
  rebuilt), the assistant's tools of the same kind as its library edits. Not yet drawn: a rig part's note on
  the Rig's stage, a clip's or the film's on their timelines (kept, listed, read by the assistant). `vikcraft-3d-annotator` (MIT, three.js) was looked at and left: it is
  aimed at CAD review.

## Motion capture from video (FEAT-3, was TODO 39): integrate MediaPipe

```mermaid
flowchart LR
  Video["Video file or webcam"] --> MP["MediaPipe Pose Landmarker<br/>(Apache-2.0, in the browser)<br/>33 landmarks, world metres"]
  MP --> Clean["Clean-up<br/>smoothing, foot contacts locked,<br/>gaps filled"]
  Clean --> Retarget["Retarget to the rig (ours)<br/>bone rotations from landmarks,<br/>IK for hands and feet"]
  Retarget --> Clip["Clip in the animation editor<br/>(edited, saved like any clip)"]
```

- **Use:** MediaPipe Pose Landmarker (Apache-2.0; runs in the browser, about 6 MB for the light model).
- **Write ourselves:** the retargeting onto our rig. Kalidokit (MIT) solves the same step for VRM avatars
  and is a reference for the maths, but it is deprecated.
- **Not usable:** GVHMR (non-commercial licence); WHAM (MIT code, but it needs the SMPL body model,
  whose licence forbids commercial use).

## 3D models from a photo or text (FEAT-4, was TODO 49): a local GPU service

```mermaid
sequenceDiagram
  participant U as User / assistant
  participant E as Editor (tool generateModel)
  participant S as GPU service
  participant L as Model library
  U->>E: "make a wooden cart" (text) or a photo
  E->>S: request (image, or text → image first)
  S->>S: TRELLIS.2: mesh + PBR textures (GLB)
  S->>S: UniRig: skeleton (if it should move)
  S-->>E: GLB (+ skeleton)
  E->>E: skin weights (ours, until UniRig's skinning is released)
  E->>U: preview in the view
  U->>E: Apply
  E->>L: added to the model library (one undo step)
```

- **TRELLIS.2** (Microsoft, MIT code and weights): one image → mesh with PBR materials; also textures an
  existing mesh from reference images. The reference code needs Linux and an NVIDIA GPU with 24 GB; on the
  laptop (AMD Radeon 780M, Windows) it runs through **[trellis.cpp](https://github.com/pwilkin/trellis.cpp)**
  (MIT; a C++/GGML port, no Python; Windows binaries for Vulkan, ROCm and CUDA). Its `trellis-server` is the
  GPU service of the diagram: `POST /generate` (release v0.8.1; `/jobs` on its main branch) with an image, resolution 512/1024/1536, seed,
  face target → a GLB (UV-textured, PBR: base colour, metal-roughness, normal
  map). Weights: [ilintar/trellis2-gguf](https://huggingface.co/ilintar/trellis2-gguf), the q4 set (6.6 GB;
  q8 11 GB, full 16.5 GB). Its image encoder, DINOv3, is under Meta's own licence (to check before a generated
  model ships); BiRefNet (background removal) is MIT. Reported: 6–12 min at 1024 on a Strix Halo iGPU;
  [trellis2-consumer](https://github.com/4lbi3/trellis2-consumer) (Python, Linux/WSL2 + ROCm only for AMD)
  measured 3–11 min on a 780M. Setup and the test on this laptop: [local-3d-generation.md](local-3d-generation.md).
- **Fallbacks:** TripoSR (MIT; PyTorch on the CPU, about a minute, vertex colours) and InstantMesh
  (Apache-2.0), lower quality.
- **UniRig** (MIT): predicts the skeleton, but only on NVIDIA (spconv, flash-attn, torch_scatter: no AMD or
  CPU route found, 2026-12-12). So the skeleton is fitted by the engine itself (a humanoid: our skeleton
  placed in the mesh by its silhouette and cross-sections) and skinned by ours.
- **Text to 3D:** TRELLIS.2 takes images only; a text-to-image model goes first (its licence to be checked
  when chosen).
- **Not usable:** Hunyuan3D (Tencent's licence excludes the EU, the UK and South Korea).
- **Looked at, not for this:** Nedo (Apache-2.0, a neural cloth solver, CUDA only; the engine's cloth is
  its own shared solver); Sculta / "forma" (GPL-3.0 headless modelling engine with its own MCP server:
  usable only as a separate tool beside the engine, never linked into it).

## Planned

From [the plan's assistant area](../plans/PLAN.md#the-assistant-local-ai-and-outside-tools), and the assistant's
package inside other items (each new editor feature ends with its tool, so the assistant can do what a person can):

| Item | What the assistant gets | Status |
|---|---|---|
| [FEAT-166](../plans/PLAN.md#feat-166) (P1) | A person from a picture placed as an agent in the world | partly done: the fit, the skin, the Rig's clips |
| [FEAT-3](../plans/PLAN.md#feat-3), [FEAT-7](../plans/PLAN.md#feat-7) (P2) | Motion capture cleaned (foot contacts, smoothing); fitting a skeleton and keying a clip as tools | FEAT-7 done on its branch (WP-ASSISTRIG: `rigModel`, `keyClip` `setKeys`, `moveCamera`, streamed replies); FEAT-3 partly done |
| [FEAT-6](../plans/PLAN.md#feat-6) (P2) | The MCP test drive's gaps (the Rig's backdrop, a garment's fabric) | open |
| [FEAT-140](../plans/PLAN.md#feat-140), [FEAT-141](../plans/PLAN.md#feat-141), [FEAT-142](../plans/PLAN.md#feat-142) | A shot to Blender; Blender driven through a bridge of its own; imports from Blender | open |
| [FEAT-163](../plans/PLAN.md#feat-163), [FEAT-164](../plans/PLAN.md#feat-164) | A Gaea terrain in; a scene to D5 Render | open |
| [FEAT-4](../plans/PLAN.md#feat-4) (P3) | A model from text (a text-to-image model before TRELLIS.2) | partly done: photo → model |
| [FEAT-131](../plans/PLAN.md#feat-131), [FEAT-160](../plans/PLAN.md#feat-160), [FEAT-161](../plans/PLAN.md#feat-161), [FEAT-162](../plans/PLAN.md#feat-162) | Tools loaded mid-chat in Continue; the groups counted by a real tokenizer; the scripts group split; group words in other languages | open |
| [FEAT-233](../plans/PLAN.md#feat-233) T7 | A tooth chart in the editor; `listTeethSets`, `makeTeethSet` (and a tongue-set maker) | open (sets are chosen today through `sculptFace`) |
| [FEAT-235](../plans/PLAN.md#feat-235) W4 | Lay a water path (stream, race, channel, canal) and put a structure on it (gate, weir, lock, wheel, culvert) | open; W1–W3 done by hand in Terrain › Water paths |
| [FEAT-236](../plans/PLAN.md#feat-236) SR3 | Lay a route of either kind (rail or sea) with its stops, and assign a service | open |
| [FEAT-238](../plans/PLAN.md#feat-238) RT4 | Make a named line with its stations and timetable; set a road's traffic density over the day and its vehicle mix | open (P1) |
| [FEAT-237](../plans/PLAN.md#feat-237) ST5 | Make a strategy map's unit kind, its upgrade tree, a scenario | open (P3) |

What this means for the budget: water paths, routes and services, traffic and strategy add perhaps four groups, each
kept to the size above with its own words, so a local model asking "put a lock on the canal" gets the water group and
not the routing one.
