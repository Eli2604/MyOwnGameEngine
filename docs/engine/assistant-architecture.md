# The AI assistant, motion capture and model generation: architecture

How the editor's AI assistant (PLAN3 FM, built), spatial annotations (PLAN3 FN, built), motion capture from video
([FEAT-3](../plans/features-plan.md#open-requests)) and 3D model generation ([FEAT-4](../plans/features-plan.md#open-requests)) fit together, and which open-source parts they use. The rule
for every piece: the engine's own code stays in the browser with no new npm dependencies; anything that
needs a big GPU runs outside the engine as a separate service and is reached through the assistant's tool
table, never linked into the engine.

## Intent routing and subtask budgets

Both agents should perform a cheap intent pass before a detailed agent turn:

```mermaid
flowchart LR
  Q["User question"] --> R["Cheap intent model<br/>classify + split"]
  R --> C["Coding/test subtask<br/>coding model + bounded files"]
  R --> E["Editor subtask<br/>task model + small tool group"]
  R --> G["3D/motion subtask<br/>generation model + GPU service"]
  C --> A["Continue handover or result"]
  E --> P["Assistant preview + Apply"]
  G --> L["Objects library + result"]
```

- The editor pane sends the question to a user-selected Ollama router model. The router uses no full tool
  table and returns at most six subtasks with a role and tool groups.
- Each subtask may use a user-selected task model and only its returned tool groups. Attachments, the active
  navigation pane, open object and annotations are passed as context to every subtask.
- Continue uses `npm run intent-route -- "task"` or `/route-task` and
  [.continue/intent-router.json](../../.continue/intent-router.json) for the same cheap classification and
  model/tool mapping. Continue cannot switch a running model automatically, so a route that names a stronger
  model is handed over explicitly and the user switches in the model menu.
- Small tools and short messages are mandatory. A code subtask never receives the full engine table; an
  Objects subtask never receives the whole scene/world table. A handover contains done, found, next and
  needs, then starts a fresh Continue chat.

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

  subgraph GPU["GPU service (optional, 24 GB NVIDIA)"]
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
  service of their own.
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
  outside library would duplicate. As built (editor-and-tools.md "Annotations"): an object's note names it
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
