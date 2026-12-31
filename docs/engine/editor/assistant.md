# The AI assistant (🤖 Assistant: Ollama and MCP)

Ask a model about what is marked in the editor ("what is this?", "paint this wall as brick", "place a
broadleaf forest at 20, 30", "make a clip of him climbing", "make it rain at dusk") and let it act through
the editor's own commands. A local model in the editor's 🤖 Assistant pane (Ollama), or any MCP client
(Claude Code, Claude Desktop, Continue, an Ollama MCP client) through the MCP bridge, calls the same table
of tools. Part of the [editor and tools index](../editor-and-tools.md). How requests are routed to models
and tool groups, the object-to-rig workflow, motion capture and model generation are in
[assistant-architecture.md](../assistant-architecture.md); the notes it reads and writes are in
[annotations.md](annotations.md).

## How it behaves

- **Preview first.** Every change is a preview (a cyan ghost in the view, red for what would go, and a card
  with what would change: `editor/assistantGhost.js`); applied, it is **one undo step** (Ctrl+Z, or the
  `undo` tool). An edit without `apply: true` changes nothing; `applyPreview { previewId }` or the same
  call with `apply: true` does it.
- **Local by default.** The pane talks to Ollama on 127.0.0.1 (a base that is not this machine is
  refused); the MCP bridge listens on 127.0.0.1 only. An **online fallback** is opt-in in the pane: any
  OpenAI-compatible `/chat/completions` endpoint, tried only after the task's local model fails
  (`editor/assistantRemote.js`).
- **Ids and units.** Object ids are the editor's numbers (depth first, as the outliner lists them); left
  out, the selection. Positions are world metres.

```
  Ollama (127.0.0.1:11434) ◀─ /api/chat, tools ─▶ 🤖 Assistant pane ─┐
                                                                     ├─▶ AssistantApi ─▶ the editor's commands
  Claude Code / Claude Desktop / an Ollama MCP client                │   (assistantApi.js)  (snapshot, rebuild, undo,
     │ MCP, JSON-RPC over stdio                                      │                       the Terrain strokes, the
     ▼                                                               │                       libraries, the film script)
  scripts/mcp-server.mjs ── 127.0.0.1:5245, token ── SSE + POST ─────┘
```

## The pieces

- `src/editor/assistantTools.js`: the one table of tools (name, title, description, JSON schema, kind
  `read`, `view` or `edit`), as data, shared by the page, the Ollama pane and the bridge (`mcpTools`,
  `ollamaTools`, `checkArgs`), and the tool groups (`TOOL_GROUPS`, `pickToolGroups`).
- `src/editor/assistantApi.js` `AssistantApi`: the tools done in the page. An edit plans its change on a
  copy of what it changes (the scene as undo keeps it, or a library) for the preview (`changes`: fields
  before and after; `ghost`); applied, the same plan runs on the real thing between the editor's
  `snapshot()` and `rebuild()` (a library: its own undo entry, `Editor.pushUndo({ undo, redo })`).
  `api.call(name, args, { source })` → the result, or `{ error }` (arguments checked against the schema).
- `src/editor/assistantPane.js`: the pane (🤖 Assistant in the top bar, `editor.openAssistant()`): the
  chat, each tool call, the preview cards with Apply / Discard; the bridge's port and token, Connect.
- `src/editor/assistantOllama.js`: Ollama's `/api/tags` and the tool loop on `/api/chat` (`chatLoop`), the
  system prompt with the selection and the open notes near it.
- `src/editor/assistantIntent.js`: the request classified by a small local model, each subtask given only
  the tool groups and model likely to finish it ([assistant-architecture.md](../assistant-architecture.md#intent-routing-and-subtask-budgets)).
- `src/editor/assistantBridge.js` and `scripts/mcp-server.mjs`: the MCP server (stdio, newline-delimited
  JSON-RPC 2.0: `initialize`, `tools/list`, `tools/call`, `resources/list`, `resources/templates/list`,
  `resources/read`, `ping`; protocol 2025-11-25 … 2024-11-05) and its bridge to the page: the page opens
  `GET /page/events?token=…` (server-sent events: the requests) and answers on `POST /page/reply`
  (`X-Engine-Token`). The token is random (or `--token`, `ENGINE_MCP_TOKEN`); a request without it, from
  another host name (DNS rebinding) or another site's origin is refused; the server binds 127.0.0.1 only.
  A refused request's body is drained, so its client reads the 403 rather than a reset. When the MCP
  client goes (stdin ends) the bridge ends the page's stream, closes its idle sockets and waits for its
  server to close (anything still busy is cut after a second), then exits: the page sees its stream end
  cleanly, not a reset (WP-MCPFLAKE).
- Tool implementations by area: `assistantObjects.js` (📦 Objects), `assistantStudio.js` (scenes, people,
  groups, camera, movie), `assistantAuthoring.js` (face, groom, garments, clip keys, materials),
  `assistantScripts.js` (scripts), `assistantLibrary.js` (library files), `assistantSceneTools.js`
  (rivers, lights, camera keys, VFX), `assistantSpeech.js` (text lines and speech),
  `assistantGenerate.js` (models from photos or point clouds, clips from video, a house),
  `assistantWorld.js` (house from a floor plan, terrain from a map area), `assistantLipsync.js` (face
  capture from video), `assistantWater.js` (water paths, the structures on them, working a gate or lock).

## The tools, by group

186 tools (49 read, 37 view, 100 edit on 2026-12-25), each in at least one group. A local model gets the
groups its request's words call for (`look` always, `scene` when nothing else is called), and can load
another. The groups (`TOOL_GROUPS`, the code is the reference):

| Group | For | Tools |
| --- | --- | --- |
| look | see the scene and what is selected, object types, materials, help | `getScene`, `getSelection`, `describe`, `listObjectTypes`, `listMaterials`, `help`, `select`, `groundAt`, `screenshot` |
| scene | place, move, change, paint or delete objects; apply or discard a preview; undo, redo | `placeObject`, `moveObject`, `deleteObject`, `setParams`, `setMaterial`, `applyPreview`, `discardPreview`, `undo`, `redo` |
| lights | the scene's lights: add, change, key over time | `addLight`, `editLight`, `keyLight` |
| world | weather, time of day, play and pause, who is in the world, a car's wipers, a tracking order | `getWeather`, `setWeather`, `setTime`, `play`, `pause`, `setMode`, `setPanes`, `listPeople`, `lookAt`, `playBenchClip` ([a clip with its objects](rig.md#objects-with-it-a-man-picking-up-a-crate)), `setWipers` ([the wipers](../vehicles/cars.md#the-wipers-feat-356)), `trackOrder` ([tracking ordered](../people/senses-and-intel.md#tracking-following-anothers-path)) |
| terrain | paint the terrain, rivers, water paths and their gates, weirs, wheels and locks, a reef, dunes, lava, ivy, forests | `paintTerrain`, `paintRiver`, `editRiver`, `layWaterPath`, `putOnPath`, `operateWater`, `placeReef`, `placeDunes`, `placeLava`, `placeLavaStream`, `placeIvy`, `placeForest`, `groundAt` |
| vfx | the Rig's VFX particle effects; fixed to a bone or a held prop (the 📦 object in his hand) with a light trail, also on the men in Play and films ([light painting](rig.md#vfx-particle-effects-and-light-painting)) | `listVfx`, `setVfx`, `keyVfx` |
| speech | text lines with text-to-speech by emotion | `listSpeechLines`, `getSpeechLine`, `listEmotionVoices`, `addSpeechLine`, `updateSpeechLine`, `removeSpeechLine`, `speakLine` |
| files | new, open, export a scene; examples and library files; an agent, group or object duplicated ([Duplicate](projects-and-files.md#duplicate-one-way-everywhere-wp-duplicate), WP-DUPLICATE) | `newScene`, `loadScene`, `exportScene`, `listExamples`, `openExample`, `exportItem`, `importItem`, `duplicate` |
| notes | the notes pinned in the scene | `listAnnotations`, `getAnnotation`, `addAnnotation`, `replyToAnnotation`, `resolveAnnotation` |
| agents | the agents library: make, delete, kit, voice, skills, looks | `listAgents`, `getAgent`, `newAgent`, `deleteAgent`, `setAgentKit`, `setAgentBody`, `setAgentVoice`, `listSkills`, `setAgentSkills`, `listLooks`, `setAgentLooks`, `showAgent` |
| body | a human's body designed, sculpted, groomed; splats; bandages on him ([bandages](../people/clothes-and-kit.md#bandages-feat-435), WP-BANDAGE) | `designBody`, `sculptBody`, `sculptFace`, `setAgentSculpt`, `groomBrush`, `paintHair`, `setHairZone`, `splat`, `bandage` |
| clothes | dress him, cut a garment, kit items | `dressAgent`, `wearGarment`, `kitItem`, `getGarment`, `editGarment` |
| animation | clips; a rig item's animations and their events | `listClips`, `getClip`, `makeClip`, `keyClip`, `updateClip`, `deleteClip`, `getRigEvents`, `editRigEvents`, `getRigDetail`, `editRigDetail` |
| layout | a rig's or building's layout table and typed points | `getRigLayout`, `editRigLayout` |
| tuning | a rig file's numbers (its tuning), read and set (FEAT-247 (3)); the hit marks' sizes and the blood's colour ([the Rig's ▸ Wounds](rig.md#wounds-the-hit-marks-numbers), WP-WOUNDTUNE; `save: true` writes hitMarks.json, WP-WOUNDSAVE; `setRigTuning`'s `save: true` its rig file, WP-SAVEUNIFORM) | `getRigTuning`, `setRigTuning`, `tuneHitMarks` |
| groups | the 👥 Groups library; the factions (a group's `faction` in `makeGroup` / `editGroup`; `listFactions`, `setFactions`: [story](story.md#the-factions-pane); `setFactions`' `save: true` writes factions.json, WP-SAVEUNIFORM) | `makeGroup`, `editGroup`, `placeGroup`, `setHomeSetup`, `deleteGroup`, `listFactions`, `setFactions` |
| materials | the material library | `listMaterials`, `makeMaterial`, `assignMaterial`, `deleteMaterial` |
| generate | models from a photo or point cloud, clips from video, a house | `buildHouse`, `modelFromPhoto` (`objectOnly`: just the object, FEAT-495), `pictureStep` (a picture object's next step on demand: find what it shows, make it), `modelFromPointCloud`, `clipFromVideo`, `objectMotion`, `saveObjectToProject`, `listObjectTypes`, `placeObject`, `listClips` |
| worldbuild | a house from a floor plan, terrain from a map area | `listWorldTools`, `setWorldTools`, `houseFromFloorplan`, `terrainFromMap`, `placeObject`, `listObjectTypes` |
| lipsync | face capture onto a head model; a recorded line kept with an object's head (its sound, words, mouth, emotion: WP-LIPSYNC2) | `listLipSyncTools`, `setLipSyncTools`, `lipSyncFromVideo`, `listLipSyncTracks`, `playLipSyncTrack`, `deleteLipSyncTrack`, `lipSyncFromAudio` |
| objects | the 📦 Objects module's object: read, show, mesh edits, booleans, uv, remesh | `getObject`, `objectPicture`, `setObjectView`, `editMesh`, `previewBoolean`, `unwrapUV`, `remesh`, `quadRemesh` |
| objectParts | pieces, textures, material layers, physics, rig roles | `importTexture`, `setMaterialLayers`, `splitObject`, `proposePieceSplit`, `setObjectPieces`, `objectRig`, `saveObjectRig`, `makeObjectRigGroup`, `promotePiece`, `absorbObject`, `setObjectPhysics`, `paintObjectHair` |
| movie | the place's movie: script, shots, camera moves, play, record | `getFilmScript`, `editFilmScript`, `addShot`, `playMovie`, `setCamera`, `keyCamera`, `record`, `wait`, `getRecording` |
| transport | routes (road, railway, sea, air) with named stations, lines with their timetables, departures; a road's traffic and the city's life (FEAT-247) | `layRoute`, `makeLine`, `listTransport`, `getDepartures`, `setRoadTraffic`, `getCityLife`, `setCityLife` |
| ground | the Rig's View › Ground: the soil under its item, its depth, a trace scene (FEAT-258) | `setRigGround` |
| logic | the scene's game logic rules and scripts | `listLogic`, `checkLogic`, `setLogicRule`, `deleteLogicRule`, `setLogicScript`, `deleteLogicScript` |
| scripts | every script's steps and events; play, fire, reply | `listScripts`, `getScript`, `listScriptEvents`, `createScript`, `updateScript`, `deleteScript`, `addScriptStep`, `updateScriptStep`, `deleteScriptStep`, `moveScriptStep`, `setScriptEvent`, `deleteScriptEvent`, `playScript`, `getScriptState`, `fireEvent`, `chooseReply` |

**Kept short for small models.** Every group's descriptions follow one trimming rule: enums are kept, defaults go in
brackets, and no prose repeats what the schema already says (all groups 29 460 → 26 228 tokens; `body` 4 611 →
3 788, `agents` 2 595 → 2 117, `movie` 2 499 → 2 028), the schemas checked equal before and after, with a ceiling per
group in test/assistantMcpLoad.test.js. **The group words** pick groups carefully: a word the Objects share with the
world (`bridge`, `layers`, `rust`, `textures` …) counts for `objects` only next to an object's word (the lid, the
crate, the object …), and the other groups' false friends are fenced too (play the movie, open the door, a two-story
house, face north, a coat of paint, a security camera …); 64 phrasings over every group are picked right.

The bridge adds `bridgeStatus` (connected?, port, token), and with a subset `loadTools` / `unloadTools`.
**Resources**: `engine://scene`, `engine://selection`, `engine://film-script`, `engine://annotations`,
`engine://help`, `engine://help/{topic}` (help.html, read by the bridge itself).

### Scene, terrain and world

`paintTerrain` does the Terrain mode's brushes (raise, lower, smooth, flatten, noise, paint, vegetation,
erase); `placeForest` the forests (needle, broadleaf, jungle, bamboo: the Plant brush, or a vegetation
patch without a terrain); `placeReef` refuses on land ([terrain-tools.md](terrain-tools.md)). Water paths
(FEAT-235 W4, `editor/assistantWater.js`; [terrain-tools.md](terrain-tools.md#water-paths-from-the-assistant)):
`layWaterPath` lays a path along waypoints as the 〰 River tool does (kind, width, depth, lining, level, fall, flow,
source; the same name lays it again, its old channel filled, what stands on it following); `putOnPath` puts a
sluice, weir, waterWheel, canalLock or culvert on it at a waypoint or m along it (linked: on its bed, its width the
path's), or a spout or tipFrame on its bank pouring in (not linked); `operateWater` holds or lets go a gate, cycles
or stops a lock's keeper: in Play the running world's (not saved), else the placement's `openAt` / `cycle` (one
undo step). `describe`
gives an object's parameters with their options and ranges; `screenshot` a JPEG of the view.

### The studio: a scene, people, a team and a movie from nothing

(`assistantStudio.js`; the MCP test drive `scripts/mcp-showcase.mjs` builds a whole scene with them alone,
[docs/showcase/rescue-team-script.md](../../showcase/rescue-team-script.md).)

- *A scene*: `newScene` (name, world size, voxel, ground; undo brings the old one back), then `placeObject`
  (a `terrain` with its `areas`: hills, a pond, a levelled yard; a house), `paintTerrain`, `placeForest`;
  `exportScene` (the .scene.json) and `loadScene` (a client keeps its work between sessions).
- *People*: `newAgent` (a copy of another agent or a preset; a dog of a breed); `designBody`
  (`sim/bodyDesign.js`'s handles: a design or a random body, the skeleton's factors, build and definition,
  body fat, muscle per group, fat per region, age, posture, asymmetry, the skin's veins, tendons and scars, and the
  head skin's stiffness `skin.stiffness`, his body's `headSkin` as the 🙂 Head tab's slider sets it: WP-SAVEUNIFORM;
  `measurements` (cm: waist, headCirc, height, chest, hips…) his body sized to them, `measure` his measurements in the
  result, FEAT-514: [the body › Measurements](../people/body.md#measurements-the-ruler-and-the-tape-feat-514));
  `sculptBody` (the Rig's sculpt brushes at a bone seen from a side, dabs along a line, mirrored);
  `setAgentLooks` (looks, groom merged region by region, face sliders; a dog's fields) and `listLooks`
  (every field, slider, template, cloth, print and breed with its range); `dressAgent` (garments from their
  templates cut on his body: cloth, colours, print, ease, layer); `setAgentSkills` (a preset tree, nodes
  added with what they need, removed with what needs them) and `listSkills`.
- *Groups*: `makeGroup` (made, or the one of that name changed: kind, side, members, formation, behaviour)
  and `placeGroup` (the group as one object in the scene, its agents' definitions copied in; `home` a terrain area, `setup`
  a campfire or a military camp round its rally point); `setHomeSetup` sets a home place up (or takes it away) on its own
  ([groups](groups.md#home-set-up-round-its-rally-point-a-campfire-a-military-camp)).
- *Seeing it*: `showAgent` (an agent, dog or animal on the Rig's stage: his layers from simple shapes
  through skeleton, muscle, bare, clothes and kit; far or close rung; a shot: full, three-quarter, upper,
  face, hands, side, back, feet; turned; a clip played or held; the body's triangles reported);
  `setCamera` (the world's or the Rig's camera); `listPeople` (who is where, doing what: the names a film's
  script takes; dogs too); `groundAt` (the ground's or a floor's height at points).
- *A movie*: `addShot` (a film camera aimed at a point, lens, grade, grain, depth of field, shake and move,
  on the place's movie timeline), `editFilmScript` (beats and cues: walk, run, put, play a clip, say, feel (a face's emotion for a while,
  WP-EMOKEYS); a dog
  cast by name), `playMovie`; `record` (start, title, pause, resume, stop: the view to a WebM by WebCodecs
  on the movie's own clock: `cinema/recorder.js`, `cinema/webmWriter.js`), `wait` (page or movie seconds;
  the camera orbited or dollied meanwhile; `ready`: until the scene is all in), `getRecording` (the movie
  in base64 pieces).
- The bridge waits up to 10 minutes for the long ones (wait, record, showAgent, sculptBody, a new scene, a
  group placed).

### Authoring: face, hair, garments, clips, groups, materials

(`assistantAuthoring.js`; previewed, one undo step each.)

| Tool | What it does |
| --- | --- |
| `sculptFace` (edit) | The sculpt brushes on his face at its spots (forehead, brow(L/R), eye, underEye, noseBridge, nose, noseTip, nostril, cheek, cheekbone, upperLip, lowerLip, mouthCorner, chin, jaw, temple, ear), in the head's frame, mirrored; a face `preset` first. Applied live in the Rig's sculpt mode, kept in his body's sculpt. |
| `groomBrush` (edit) | The Groom tab's brushes (comb a way, grow, cut, fill, thin, clump, curl, straighten, paint a colour, pattern, reset, mask, unmask) at the scalp's, brows' and beard's spots or a point of his head; mirrored; no figure needed. |
| `paintHair`, `setHairZone` (edit) | Where his hair grows, per zone ([hair zones](../people/hair-and-faces.md#where-hair-grows-painted-hair-zones-feat-417)): grow, shave or erase at a preset (goatee, sideburns, recede, chest, armL…), a spot or a point, mirrored; a zone made, its properties (length, density, clump, curl, lie, thickness, root darkening, colours), cleared or removed. Data only until stage 2 draws it. |
| `getGarment` (read), `editGarment` (edit) | A garment's pattern: panels' points and edges (length, bulge, pinned, sewn), seams; set cloth, colours, print, ease, layer (or a library material), move/insert/delete points, an edge's bulge, a dart, sew, unpick, pin, live, place, add (mirrored) and remove panels, reset, take it off. |
| `getClip` (read), `keyClip`, `updateClip`, `deleteClip` (edit) | A clip of your own: each bone's keys [t s, x°, y°, z°], the root's, its events, its face's emotion keys; set, delete, move and ease keys, the root, events, emotion keys (`setKeys` with `{ t, emotion, amount, for, side }`, `deleteEmotion`), length, loop and blends; rename or change it. |
| `setAgentSculpt` (edit) | A human from an archetype's sculpt (soldier … horseArcher): body, looks, clothes, archetype; `newAgent { sculpt }` too. |
| `editGroup`, `deleteGroup` (edit) | A group renamed, its kind, side, unit, notes, members added, removed, counted, formation and behaviour; a group deleted. |
| `makeMaterial`, `deleteMaterial`, `assignMaterial` (edit) | The material library (`render/materialLibrary.js`; `listMaterials`): a look kind, colour, roughness, metal, a procedural pattern (`render/pbr.js`) at a scale, detail maps (dirt, wear, moss, relief); put on an object (its material parameter's nearest option and colour), the terrain (its surface, or painted at points), a garment (cloth, colour, print). |

### The 📦 Objects' tools

(`assistantObjects.js`, groups `objects` and `objectParts`.) On the object open in the Objects module, or
one of its library named by `object` (id or name: opened there). See [objects-editor.md](objects-editor.md).

| Tool | Kind | What |
| --- | --- | --- |
| `getObject` | read | its faces, size, uv islands, regions (sim material, look, maps, material layers), the section and view; the library's objects |
| `objectPicture` | read | a picture of the open object, framed three-quarter |
| `setObjectView` | view | its section, view mode (shaded, wire, shadedWire, xray, flat, normals, clay, checker), the camera (front, back, left, right, top, bottom, threeQuarter) |
| `editMesh` | edit | an Edit operation (extrude, inset, bevel, bevelEdges, loopCut, merge, delete, fill, mirror, move, scale, origin, knife, bridge) on faces picked by `select` (all, facing a direction, in a box, a region's, by number) |
| `previewBoolean` | edit | add, subtract or intersect a primitive at its middle, turn and size; the stage's ghost set to it |
| `importTexture` | edit | an image (data URL, base64, a URL the page fetches) into a region's slot, its tint, tiling |
| `setMaterialLayers` | edit | a region's stack: the whole (`layers`), `add`, `remove`, `set` (kind, colours, blend, opacity, mask with painted dabs, decal) |
| `unwrapUV` | edit | smart, box, planar, cylinder, sphere |
| `remesh` | edit | voxel (closed, at a voxel size) or decimate (to a face count); symmetric; a normal map baked from the original |
| `quadRemesh` | edit | clean quads at a face count; symmetric, sharp edges' angle, all quads; the original's detail baked as a normal map |
| `splitObject`, `proposePieceSplit`, `setObjectPieces`, `promotePiece`, `absorbObject`, `objectRig`, `setObjectPhysics` | edit / read | pieces and library objects, what each piece is for its rig, physics; `proposePieceSplit` tags a head `head`, its eyes `eyes` and teeth `teeth` and says what work each piece starts (`work`: styling, animation, where) |
| `paintObjectHair` | edit | hair grown where it is painted on any piece of the object (FEAT-422): a zone (scalp, beard, brows, or its own with its length, thickness, root darkening, colours) grown, shaved or erased at named spots of a piece or the object (chin, jawL, top…) or at points in its frame, mirrored across x; saved with the object as its groom's zones ([Hair and Head](objects-editor.md#hair-and-head)) |
| `saveObjectRig`, `makeObjectRigGroup` | view | the Objects panel's *Save rig file* and *Make group* (FEAT-211): the rig its pieces prepare kept in this browser as `<name>.rig.json` (downloaded with `download`), and a 👥 group of three of it with that rig; done when called |

Each edit is planned on a copy of the mesh and shown on the Objects' stage in its place
(`stage.previewMesh`); applied, the mesh goes in as one step of the Objects' undo and one of the editor's
(`undo`, Ctrl+Z puts the mesh back). An object without uv is unwrapped (smart) before a texture or a layer.

### Scripts: every script's steps and events

(`assistantScripts.js`.) Every script the engine plays, created, read, changed, deleted and played.
Kinds: `film` (a sequence's script of the place's movie, by its name), `sceneFilm` (the scene's own film:
the intro's, the office raid's), `story` (a storyline of the 📖 Story library, id or name), `conversation`
(a storyline's, `storyId/convId`). Steps: beat, cue, action; node; line, reply. Events: `beatEnd` (a beat's
`until`), `cueTrigger` (a cue's `at`: a time or a condition), `mark` (a film's marks on the world's events),
`edge` (a story's: from, to, when, its set and action), `reply` (a reply's condition and effects).

| Tool | What it does |
| --- | --- |
| `listScripts` (read) | Every script: the movie's sequences and whether each has a script, the scene's film, the stories and their conversations; which steps and events each kind has. |
| `getScript` (read) | A script's data and its steps listed flat, each with its ref (`{ beat, cue, action }`, `{ node }`, `{ line }`, `{ reply }`). |
| `listScriptEvents` (read) | What it waits on and what it fires (marks, flags, sounds, effects; a story's actions and texts; said, talkEnded), with the words each takes. |
| `createScript`, `updateScript`, `deleteScript` (edit) | Made (a copy of another), its own fields changed (a film's name, active, look, hooks; a story's name; a conversation's with, place, start), deleted (a film's whole sequence with `sequence: true`). |
| `addScriptStep`, `updateScriptStep`, `deleteScriptStep`, `moveScriptStep` (edit) | A step added (where among its siblings; a node after another on a condition; a line after another), changed (null: taken off), deleted, reordered (a cue to another beat or time). Action kinds and conditions checked. |
| `setScriptEvent`, `deleteScriptEvent` (edit) | An event set (made or changed) or taken off. |
| `playScript` (view) | Played from a step or stopped: a film on the place's world (the movie's cameras when it has clips), the scene's film (the intro's player), a story on the story runner, a conversation opened. |
| `getScriptState` (read), `fireEvent`, `chooseReply` (view) | Where it is (a beat, flags, marks, lines said; a node, its path; the line and replies offered); an event put into the running world; a reply chosen. |

The film scripts are the scene's (one undo step as any scene edit); the stories the Story library's (an
undo entry of their own).

### Library files

(`assistantLibrary.js`; an agent, a group, an object or a story as its file, as the modules' File menus
have them: see [projects-and-files.md](projects-and-files.md).)

| Tool | What it does |
| --- | --- |
| `listExamples` (read) | A kind's examples as File › Open… lists them (`agent`, `group`, `object`, `story`; `scene`: the example projects): id, title, category, summary; `query` narrows. No kind: every kind's ids. |
| `exportItem` (read) | An item as its file (`fireSim.item`: its deps with it, an object's files in base64), by `kind` and `name` (left out: the module's selected one, else the whole library), or `all: true`. |
| `openExample` (edit) | An example (`kind`, `id`) into its library with what it needs, then selected in its module. |
| `importItem` (edit) | A file (exportItem's, a `.agent.json` …, or an older one) into the libraries. |

Both edits are previewed (what comes in, what is renamed or replaced) and applied as one undo step over
every library they touch (agents, groups, stories, clips, the archetypes' adjustments, and the objects
they bring: an undo takes them out of the store again). A name taken by a different item: `onClash`
`rename` (keep both: the default for the file's own item), `replace`, `skip` (the default for what it
carries: yours kept).

## Setting it up

1. **Ollama**: install it (ollama.com), start it (the app, or `ollama serve`), pull a model that can use
   tools: `ollama pull qwen2.5` (or `llama3.1`, `mistral-nemo`). Open the editor, 🤖 Assistant: the pane
   lists the models (⟳ again), pick one, ask. Not running: the pane says so. The editor served from an
   address that is not localhost or 127.0.0.1: start Ollama with `OLLAMA_ORIGINS` set to it. "Apply the
   model's changes without asking" gives the model `apply` (and `applyPreview`); off, you apply its
   previews.
2. **Claude Code**: `claude mcp add engine -- node <the project>/scripts/mcp-server.mjs` (a port of its
   own: `-- node … --port 5300`). Start the editor (`node scripts/serve.mjs`), 🤖 Assistant › 🔌 MCP
   bridge: the port and the token the bridge printed (in `claude mcp` logs, or ask Claude to call
   `bridgeStatus`), Connect. A fixed token: `claude mcp add engine -e ENGINE_MCP_TOKEN=<yours> -- node …`.
3. **Claude Desktop and other MCP clients**, including those that drive an Ollama model through MCP
   (ollmcp, Open WebUI through mcpo, …): the same server in their config,
   `{ "mcpServers": { "engine": { "command": "node", "args": ["<the project>/scripts/mcp-server.mjs"] } } }`.
4. **"Confirm each change"** (the bridge's section) makes an edit a client asks to apply at once wait for
   your Apply in the pane.
5. **A small model**: `--tools look,objects` (groups and tool names, comma-separated; `bridgeStatus` is
   always there; env `ENGINE_MCP_TOOLS`) sends only those. `node scripts/mcp-server.mjs --sizes` prints each
   group's size (its tools/list JSON at ~4 characters a token); `--sizes --ollama <model>` counts them in
   that model's own tokens (`scripts/toolTokens.mjs`). Started with a subset, the server also offers
   `loadTools` and `unloadTools` (`groups`: an enum of those not loaded, or loaded): the list changes while
   connected, `tools.listChanged` is true and `notifications/tools/list_changed` follows the call's answer;
   a tool not offered is refused with the group that has it. `--no-load` (or `ENGINE_MCP_LOAD=0`) leaves
   them out, for a client that lists its tools only when it connects: Continue
   (`.continue/mcpServers/engine.yaml`, [docs/local-ai-continue.md](../../local-ai-continue.md)).

Options of `scripts/mcp-server.mjs`: `--port` (5245; `ENGINE_MCP_PORT`), `--token`, `--tools`, `--no-load`,
`--sizes [--ollama <model>]`, `--help`.

## Checking it

- `scripts/mcp-script-check.mjs` (an MCP client over stdio) checks every script kind's create, read,
  update, delete, reorder and run through the tools in the page; `--authoring` the authoring tools on the Rig.
- `scripts/mcp-showcase.mjs`: the MCP test drive that builds a whole scene.
- Tests: `test/assistant*.test.js`; `test/assistantMcpLoad.test.js` holds each group's size budget (a new
  tool goes into a group, with short descriptions).
- `test/mcpBridge.js` (WP-MCPFLAKE): the bridge run over stdio and a fake editor page, shared by
  `test/assistant.test.js`, `test/assistantMcpLoad.test.js` and `test/annotations.test.js` (its page answers through
  its own BridgeClient: `pageStream`). Its `close()`s await every reply the page
  posted, the page's stream and the bridge's exit (stdin ended; killed only if it hangs), and its HTTP
  requests use an agent of their own with no keep-alive pool. A test with a bridge registers one
  `t.after` that closes the page first, then the bridge. Killing the bridge while a page reply's answer
  was still unread made "read ECONNRESET" after the test ended on a busy machine: on Windows a reset
  drops the bytes not yet read.

## Files

- `src/editor/assistantTools.js`, `assistantApi.js`, `assistantPane.js`, `assistantOllama.js`,
  `assistantRemote.js`, `assistantIntent.js`, `assistantGhost.js`, `assistantBridge.js`, and the tool
  modules listed under [The pieces](#the-pieces).
- `scripts/mcp-server.mjs`, `scripts/toolTokens.mjs`, `scripts/mcp-script-check.mjs`,
  `scripts/mcp-showcase.mjs`.

## Limits

- Not done: rigging a model from the assistant ("rig this" can set an agent's kit, body and voice and
  select him in the Rig; the Rig's skeleton fitting is not a tool); streaming replies (the Ollama loop uses
  `stream: false`).
- The route network's one tool, `waypointProps` (what the routes make at a waypoint), is in the `terrain` group
  (2026-12-23, WP-M: its four copies under other names taken out of the table).
- [FEAT-4](../../plans/PLAN.md#feat-4) (models from text or photos) is partly in the
  `generate` group; its state is in [assistant-architecture.md](../assistant-architecture.md#3d-models-from-a-photo-or-text-feat-4-was-todo-49-a-local-gpu-service).

## History

- [PLAN3 FM](../../plans/history/plan3-fa-fn.md#phase-fm--the-mcp-assistant-ollama-and-mcp-clients-in-the-editor): the assistant, Ollama and MCP.
- [PLAN3 FN](../../plans/history/plan3-fa-fn.md#phase-fn--annotations-notes-in-the-world-for-the-user-and-the-assistant): annotations.
- [PLAN3 FR](../../plans/history/plan3-fo-fz.md#phase-fr--the-mcp-test-drive-a-scene-a-person-and-a-team-built-by-an-ai-client-and-their-teaser): the studio tools, the MCP test drive.
- [PLAN3 FT](../../plans/history/plan3-fo-fz.md#phase-ft--the-missing-mcp-tools-and-every-scripts-steps-and-events-through-mcp): the authoring and script tools.
- [PLAN3 FW](../../plans/history/plan3-fo-fz.md#phase-fw--library-files-the-rigs-agents-groups-objects-and-story-open-save-import-and-export-as-the-scene-does): library files.
- [PLAN3 GE](../../plans/history/plan3-ga-gq.md#phase-ge--material-layers-and-the-objects-assistant-tools-objectlayers): the 📦 Objects' tools.
- [PLAN3 GG](../../plans/history/plan3-ga-gq.md#phase-gg--the-assistants-tools-in-continue-loaded-on-demand-and-trimmed-continuetools): tools loaded on demand, Continue.
- [PLAN3 GH](../../plans/history/plan3-ga-gq.md#phase-gh--the-tool-groups-trimmed-measured-in-a-models-tokens-picked-better-toolstrim): the groups trimmed and measured.
