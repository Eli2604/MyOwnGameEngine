# The walkthrough: one scene from map to trailer

How the editor's tools fit together as one workflow: real terrain from a map, buildings from
floor plans, a 3D model split into parts, a person with hair, cloth, voice, lip sync and motion,
and a final scene with shots that can be recorded. Each stage names the editor mode, the code,
the assistant tool and any outside helper, so a person or the AI can repeat it.

Written 2026-12-21 from the code as it is. Stages marked *(planned)* are not built yet; they
come from [open-source-tools.md](open-source-tools.md). The whole diagram is a map of the
tools, not a promise that one button runs it.

## The whole walkthrough

```mermaid
flowchart LR
  subgraph W["1 · The world"]
    M["Map area<br/>or lat, lon, radius"] --> MAP["terrainFromMap<br/>npm run map helper"]
    FP["Floor plan<br/>PDF, DXF or DWG"] --> PLAN["houseFromFloorplan<br/>npm run floorplan helper"]
    MAP --> WGLB["GLB into the<br/>Objects library"]
    PLAN --> WGLB
    WGLB --> PLACE["Place in Edit world"]
    PLACE --> TAKE["Take over the ground:<br/>terrain height map"]
    TAKE --> TSCULPT["Terrain mode:<br/>areas, brushes, surfaces"]
  end

  subgraph C["2 · The character"]
    PHOTO["Photo"] --> GEN["modelFromPhoto<br/>TRELLIS.2 on a local server"]
    FILE["GLB, OBJ or STL file"] --> OBJ["Objects library object"]
    GEN --> OBJ
    OBJ --> SPLIT["Split into regions and pieces<br/>splitObject, subobjects"]
    SPLIT --> PARTS["Body parts: material, UV,<br/>sculpt, remesh, physics,<br/>hit zones"]
    PARTS --> RIG["Rig mode: skeleton,<br/>skin weights, clips,<br/>skills, gear"]
    RIG --> LOOK["Look: face sculpt,<br/>hair groom, pattern<br/>cloth drape"]
  end

  subgraph P["3 · The performance"]
    VOICE["Voice per agent<br/>speech lines; Voicebox<br/>cloning optional"] --> LIP["Lip sync track<br/>MediaPipe face capture<br/>or Rhubarb on audio"]
    VID["Video of a person"] --> MOCAP["clipFromVideo<br/>MediaPipe pose capture"]
    MOCAP --> CLIPS["Rig clips and skill tree<br/>animation editor"]
    LIP --> FACE["Face animation"]
    CLIPS --> ANIM["Body animation"]
  end

  TSCULPT --> SCENE
  LOOK --> SCENE
  FACE --> SCENE
  ANIM --> SCENE
  SCENE["4 · Final scene in Edit world<br/>objects, zones, terrain,<br/>groups, story, weather"]
  SCENE --> PLAY["Play: the walk-through"]
  SCENE --> FILM["Film cameras and the Movie<br/>timeline: looks, lens, cuts"]
  FILM --> OUT["Recorded movie and the<br/>showcase page: basis for<br/>the trailer"]
```

Every stage is driven the same way: by hand in the editor, or by the AI assistant (Ollama or
any MCP client) through the one tool table in `src/editor/assistantTools.js`. Each edit is
previewed first and applied as one undo step (`src/editor/assistantApi.js`), and each stage's
result is saved in the scene, the library or the agent, so the next stage starts from a file,
not from a running process.

## 1 · The world: terrain and buildings

```mermaid
flowchart TD
  SRC["Source<br/>map area · floor plan · hand-made"] --> TOOL
  subgraph HELP["Local helpers, 127.0.0.1 only"]
    TOOL["houseFromFloorplan<br/>scripts/floorplan.mjs :8090<br/>PlanTo3D, auto-flat,<br/>Floorplan CAD, PlanForge"]
    TOOL2["terrainFromMap<br/>scripts/mapArea.mjs :8091<br/>three-map-terrain, ilu,<br/>meshcity, map2threejs"]
  end
  TOOL --> GLB["A GLB object in the<br/>📦 Objects library"]
  TOOL2 --> GLB
  GLB --> Q["Split and edit like any object:<br/>walls, floors, roofs, props"]
  Q --> P["placeObject: put it in the world"]
  P --> H["Terrain take-over<br/>models/terrainHeightmap.js"]
  H --> T["Terrain mode: areas, brushes,<br/>surface, grass, snow, water"]
  P --> O["Object of objects:<br/>houses, rooms, furniture"]
```

| Stage | What happens | Editor and tools | Code | Outside tool |
|---|---|---|---|---|
| Terrain from a map | A lat/lon and radius (or a place name) becomes a GLB with real elevation, OSM buildings, roads and water | Assistant tool `terrainFromMap`; helper `npm run map` | `src/editor/assistantWorld.js`, `scripts/mapArea.mjs`, `scripts/worldHelper.mjs` | three-map-terrain, ilu, meshcity, map2threejs (install outside the repo; OSM data is ODbL) |
| Building from a floor plan | A plan PDF, DXF, DWG or image becomes a walkable house GLB | Assistant tool `houseFromFloorplan`; helper `npm run floorplan` | `src/editor/assistantWorld.js`, `scripts/floorplan.mjs` | PlanTo3D, CAD-BLENDER-UNREAL-auto-flat, Floorplan CAD, PlanForge (PlanForge weights are non-commercial) |
| Place and take over the ground | The GLB is placed in Edit world; the terrain takes the height map from it | `placeObject`, "Take over this ground" | `src/models/groundTakeover.js`, `src/models/terrainHeightmap.js`, `src/editor/terrainMode.js` | — |
| Shape the land | Areas raise, dig, level and paint; brushes add surface, grass, snow and water | Terrain mode, terrain areas | `src/editor/terrainMode.js`, `src/models/terrain.js` | — |

The helper servers use the same loopback contract as TRELLIS.2: the editor posts a job, the
tool runs outside the browser, and a GLB comes back into the library. See
[floorplan-and-map-tools.md](floorplan-and-map-tools.md) for each tool's licence and flags.

## 2 · The character: model to person

```mermaid
flowchart TD
  IN["Source<br/>photo · GLB/OBJ/STL ·<br/>built-in body design"] --> LIB
  LIB["📦 Objects library entry<br/>mesh, regions, materials"] --> SPLIT
  SPLIT["Split into parts<br/>regions → subobjects"] --> EDIT
  EDIT["Mesh work:<br/>sculpt · booleans · remesh · LOD"] --> SURF
  SURF["Surface work:<br/>UV unwrap · textures · material layers"] --> PHYS
  PHYS["Physics and parts:<br/>mass, hardness, broken pieces,<br/>hit zones, wind"] --> RIG
  RIG["🦴 Rig mode<br/>skeleton fitted, skin weights,<br/>clips, skills, gear, voice"] --> FACE
  RIG --> HAIR
  RIG --> CLOTH
  FACE["Face: sculpt, expressions,<br/>face rig"] --> READY["Agent or object ready<br/>to place and animate"]
  HAIR["Hair: groom regions,<br/>brushes, shells and cards"] --> READY
  CLOTH["Cloth: 2D panels, seams,<br/>fabric, drape, fit"] --> READY
```

| Stage | What happens | Editor and tools | Code |
|---|---|---|---|
| Get a model | A photo becomes a textured mesh, or a file is imported | 📦 Objects › Import/Export; `modelFromPhoto`; local TRELLIS.2 server `npm run trellis` | `src/objects/generate.js`, `src/objects/glb.js`, `src/objects/library.js` |
| Split into parts | Named regions become separate subobjects: torso, arms, head, clothing, props | `splitObject`, `proposePieceSplit`, `setObjectPieces`, `promotePiece`, `absorbObject` | `src/editor/assistantObjects.js`, `src/objects/pieces.js` |
| Edit the mesh | Sculpt, booleans, remesh, LODs, motion of loose parts | Objects › Shape / Edit / Sculpt | `src/objects/csg.js`, `src/objects/sculptMesh.js`, `src/objects/remesh.js`, `src/objects/lod.js` |
| Surface it | UV unwrap, textures, material layers, baking | Objects › Materials / Textures & UV; `unwrapUV` | `src/objects/uv.js`, `src/objects/texturePanel.js`, `src/objects/materialLayers.js`, `src/objects/bake.js` |
| Make it physical | Mass, hardness, breaking, hit zones, wind response | Objects › Physics | `src/objects/partPhysics.js`, `src/objects/partMaterials.js` |
| Rig it | Skeleton, skin weights, clips toward the Rig's figures | 🦴 Rig mode, `Rig the …` | `src/objects/rigFit.js`, `src/rig/stage.js`, `src/rig/objects.js` |
| Face | Sculpt, expressions, blink and mouth rig | Rig › Face, sculpt tools | `src/sim/faceSculpt.js`, `src/operator/faceRig.js`, `src/rig/facePanel.js` |
| Hair | Groom regions (scalp, brows, beard, body), brushes, colours; drawn as shells and cards by distance | Rig › Groom | `src/sim/groom.js`, `src/rig/groomPanel.js`, `src/operator/hairGroom.js` |
| Cloth | Panels cut as 2D outlines, seams, fabric and layers, drape in a worker, fit check | Rig › Cloth | `src/sim/clothPattern.js`, `src/sim/clothDrape.js`, `src/sim/garmentFit.js`, `src/operator/clothFigure.js`, `src/rig/clothPanel.js` |
| *(planned)* Hair from a mesh | Baked hair on an AI bust becomes strand curves in the Objects module | Objects tool "hair from mesh" | Mesh2Hair approach, MIT (see [open-source-tools.md](open-source-tools.md#mesh2hair)) |
| *(planned)* Better UV unwrap | Automatic seams and tight packing as a new unwrap kind | `unwrapUV` kind `foil` | Foil WASM, MIT |

For a character made inside the engine instead of imported, the start is the Rig's body design
(`src/sim/bodyDesign.js`): muscle groups, fat, skeleton presets and random bodies. Both paths
end in the same place: a figure in the Rig with looks, groom, garments and voice.

## 3 · The performance: voice, face and motion

```mermaid
sequenceDiagram
  participant U as User or assistant
  participant R as Rig / Agent tab
  participant V as Voice and speech
  participant F as Face capture
  participant M as Motion capture
  participant W as World
  U->>R: set looks, voice, skills, gear
  U->>V: speech line text, emotion, tone
  V-->>V: browser speech, or Voicebox (planned)<br/>cloned or preset voice
  U->>F: lipSyncFromVideo (video file)
  F-->>R: ARKit blendshapes, head pose, gaze
  U->>M: clipFromVideo (video of a person)
  M-->>R: body clip in the animation editor
  V->>W: speak the line in Play (radio, dialogue, shout)
  R->>W: figure plays body clip and face track
```

| Stage | What it does now | Editor and tools | Code | Planned / outside |
|---|---|---|---|---|
| Voice | Each agent has a voice from body and name, or set by hand: sex, pitch, timbre, age, breath, roughness, loudness, rate | Rig › Agent; Text & speech panel; `speakLine` | `src/audio/voice.js`, `src/audio/speechLines.js`, `src/audio/radio.js`, `src/editor/assistantSpeech.js` | Browser speech synthesis now; Voicebox local service for cloning and expressive TTS: `POST /v1/audio/speech` (see [open-source-tools.md](open-source-tools.md#voicebox)) |
| Vocal sounds | Shout, scream, pain, grunt, cough, laugh, cry, whistle from a formant synth, per agent and per state | Play; agent state | `src/audio/voice.js` (`renderVocal`) | — |
| Lip sync | A video of a face becomes an ARKit 52-blendshape track with head pose and gaze, played on a head model | `lipSyncFromVideo`, `playLipSyncTrack` | `src/rig/faceMocapRun.js`, `src/editor/assistantLipsync.js` | Rhubarb Lip Sync (MIT CLI) for speech audio to visemes; planned: voice audio drives the jaw directly |
| Body motion | A clip from the editor's animation library, or captured from a video of a person | `clipFromVideo`; Rig › Clips; skill tree | `src/rig/videoMocap.js`, `src/rig/videoMocapRun.js`, `src/editor/animEditor.js`, `src/editor/skillTree.js` | Kimodo text-to-motion as a local tool server (planned) |
| Agent setup | Voice, looks, skills, gear, clips and hit zones saved with the agent | Rig › Agent / Skills / Gear | `src/rig/agentPanel.js`, `src/ai/agents.js` | — |

## 4 · The final scene: where it fits together

```mermaid
flowchart LR
  W["Terrain, roads, buildings"] --> E
  C["Characters and props"] --> E
  P["Voice, face, motion"] --> E
  E["Edit world<br/>objects, zones of several places,<br/>groups, patrols, story, weather"]
  E --> S1["Groups and squad skills"]
  E --> S2["Story: conversations and choices"]
  E --> S3["Physics: fire, water, destruction"]
  E --> CAM["Film cameras, keyframes,<br/>paths, lens and looks"]
  S1 --> SCENE["Scenario file and showcase card"]
  S2 --> SCENE
  S3 --> SCENE
  CAM --> MOVIE["Movie timeline: clips, cuts,<br/>dissolves, script track"]
  SCENE --> PLAY["Play: walk or ride through it"]
  MOVIE --> REC["Record WebM / WebGL canvas<br/>or replay the film"]
  PLAY --> TRAILER["Trailer shot list"]
  REC --> TRAILER
```

| Stage | What happens | Where | Code |
|---|---|---|---|
| Lay out the scene | Place objects, set zones and places, weather and time, water, fire at start | Edit world | `src/editor/editor.js`, `src/scenarios.js`, `src/editor/sceneFile.js` |
| Populate and behave | Agents, squads, patrols, groups, formations, stories with branching talk | Groups, Story, Agent tabs | `src/ai/groups.js`, `src/editor/patrolPanel.js`, `src/story/story.js`, `src/story/conversationEditor.js` |
| Make it live | Heat, fire, smoke, weather, water, cloth in wind, destruction | Play; simulation core | `src/sim/`, `src/models/clothWorks.js` |
| Shoot it | Film cameras with lenses, focus, moves, paths, keys; Movie timeline clips and cuts; looks (grades, drawn styles, lens flare, blur) | Edit world › + Add › Film camera; 🎬 Movie; film pane | `src/models/camera.js`, `src/cinema/`, `src/editor/filmPane.js`, `src/render/cinePost.js` |
| Script it | Beats, cues on time or events, actions (walk, say, spawn, weather, effect) | Film pane; script lane | `src/cinema/filmScript.js`, `src/cinema/scriptPlayer.js` |
| Save, show, record | Scene saved in JSON or the project folder; showcase card; Play movie; ⏺ Record saves WebM | Scene file, showcase page | `src/editor/libraryFiles.js`, `showcase.html`, `src/cinema/filmPlayer.js` |

## Built, external and planned

| Piece | Status |
|---|---|
| Object import, split, sculpt, UV, materials, physics, rig | Built in the editor |
| Body design, face sculpt, hair groom, pattern cloth and drape | Built in the editor |
| Voice per agent, speech lines, vocal sounds | Built in the editor (browser speech synthesis) |
| Lip sync from video (MediaPipe Face Landmarker), body mocap from video | Built in the editor |
| Terrain from a map, house from a floor plan | Editor tools and helpers built; the outside tools are installed by the user |
| Film cameras, Movie timeline, script cues, recorded movies | Built in the editor |
| Voicebox voice cloning and TTS for lines, dictation for the assistant | External local service, not integrated yet |
| Foil automatic UV unwrap | To integrate (MIT WASM) |
| Hair from a mesh (Mesh2Hair approach) | To add as an Objects tool |
| Audio-driven lip sync from a voice line | Planned |
| Kimodo text-to-motion clips | Planned |

## Using this as a trailer outline

The stages above are also the trailer's beats. Each beat is a short clip of one stage moving
from input to result, and the last is the assembled scene:

1. **The land appears:** a map area becomes terrain and buildings; the ground is taken over and
   shaped.
2. **A house rises:** a floor plan becomes rooms, then is placed on that land.
3. **A face from a photo:** a photo becomes a model, then is split into parts and sculpted.
4. **Someone becomes a character:** hair is groomed, clothes are cut from patterns and draped,
   the figure is rigged and given a voice.
5. **Words and motion:** a speech line is spoken, a face video becomes lip sync, a body video
   becomes a clip.
6. **The world runs:** the scene plays live: fire, weather, water, people, squads, a story choice.
7. **The film:** the Movie timeline cuts between camera shots, the final shot card shows the
   showcase page and the recorded WebM.

Each beat already has an input file and an output in the engine (the showcase cards and the
assistant tools), so a trailer script can call the same tools the walkthrough describes.
