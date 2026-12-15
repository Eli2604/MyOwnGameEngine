# Search and rescue at the farmhouse: the MCP test drive's script

An AI client builds a whole scene through the engine's MCP server (scripts/mcp-server.mjs) and nothing else: the land
and a house, a rescuer from the simple shapes to her clothes, her team and their dog, the team at work, and a teaser
of it (PLAN3 FR). The client is scripts/mcp-showcase.mjs, its stages scripts/mcp-showcase-stages.mjs: run it again
with

    node scripts/serve.mjs                       # the editor
    node scripts/mcp-showcase.mjs                # prints the bridge's port and token: 🤖 Assistant › 🔌 MCP bridge › Connect
    node scripts/mcp-showcase.mjs --stages terrain,house,save     # a part of it

(or with `--cdp <port>` of a Chrome started with `--remote-debugging-port`, which it opens and connects itself).
The library's edits (the agents, the groups) stay in the browser's library, so a stage can be run on its own; the
scene is kept between sessions by `exportScene` (the `save` stage) and opened again by `loadScene` (`load`).

The scene it made is the example `rescueTeam` (src/scenes/rescueTeam.js; File › Open › Examples; the showcase's
card). The first teaser (58.7 s, PLAN3 FR) was taken out of the repo on 2026-12-11; the new one is planned below
("The teaser, to be made") and is made later.

## The stages and their MCP calls

Every call is `tools/call` with the tool's name and arguments; an edit with `apply: true` (one undo step each).

1. **The land** — `newScene` { name, 56 × 16 × 56 m, voxel 0.25 } · `placeObject` { type: terrain, its areas: the
   hill, the ridge, rocks on the hill, the pond and its muddy shore, the levelled gravel yard, the track } ·
   `paintTerrain` noise on the hill, smooth at its foot, mud where the track meets the yard · `placeForest` needles on
   the hill, broadleaves by the ridge, the pond and the corner · `setWeather` { autumn, 17:12, sun 0.85, wind 2.5 m/s } ·
   `setMode` edit · `setCamera` · `wait` { ready } · `screenshot`.
2. **The house** — `listObjectTypes` { query: house } · `placeObject` { type: furnishedHouse, on the yard } ·
   `describe` · `setMode` play · `setCamera` · `wait` { ready } · `screenshot` · `exportScene` (kept).
3. **The body** — `listAgents` · `deleteAgent` / `newAgent` { Lena, from: Civilian } · `designBody` { reset } ·
   `showAgent` { view: shapes } (a capsule on each bone) · `showAgent` { figure, detail: low } and { detail: high }
   (the far rung against the close one: the triangles each) · `designBody` { design: tallWoman, bones: shoulders,
   thighs, shins, neck, hands, feet } · `showAgent` { skeleton } · `designBody` { build, definition, muscle per group }
   · `showAgent` { muscle } · `designBody` { fat, fat per region, posture, asymmetry } · `sculptBody` { the deltoids'
   caps inflated, the calves' heads, the chest smoothed; mirrored } · `designBody` { skin: veins, tendons, a scar } ·
   `showAgent` { skin: three-quarter, face, hands } · `getAgent`.
4. **Grooming, cloth, garments** — `listLooks` · `setAgentLooks` { skin, a ponytail, its colour; groom: the scalp's
   length, density, clumps, curl, lie, root and tip colours, the brows; face: a woman's head, cheekbones, jaw, chin,
   nose, eyes, lips, brows, the iris and lips' colours } · `showAgent` { face, turned } · `dressAgent` { a T-shirt,
   cargo trousers in canvas, a signal-red nylon jacket, leather boots and gloves } · `showAgent` { clothes } ·
   `setAgentKit` { no weapon; a helmet, a radio, a medical bag, a rope, a torch, a pack } · `setAgentVoice` ·
   `showAgent` { figure }.
5. **The rig and skills** — `listSkills` { medic, radio, rescue } · `setAgentSkills` { the medic's care, the radio,
   search and rescue: searching a building, triage, handling a search dog, leading a rescue } · `showAgent`
   { skeleton, clip: liftCasualty } · `wait` · `showAgent` { figure, clip: firstAid }.
6. **The team** — for Tom, Ines and Ravi: `newAgent` { from: Lena } · `designBody` { random: seed and sex, build } ·
   `setAgentLooks` { their own skin, hair, beard, groom, face } · then `newAgent` { Kaya, a malinois } ·
   `setAgentLooks` { dog: size, search, tracking } · `newAgent` { Jonas, from: Civilian } · `designBody`
   { oldMan } · `setAgentKit` · `dressAgent` { a check shirt, jeans, boots } · `makeGroup` { Rescue team: squad,
   friend, Lena, Tom, Ines, Ravi, Kaya, a line } · `makeGroup` { Casualty } · `showAgent` each, upper.
7. **At the house** — `getScene` · `placeGroup` { Rescue team on the track } · `placeGroup` { Casualty in the hall }
   · `setMode` play · `wait` { ready } · `listPeople` · `setCamera` · `screenshot` · `exportScene`.
8. **The work** — `listPeople` · `groundAt` { the door, the hall, the yard… } · `editFilmScript` { replace: three
   beats } · `addShot` ×4 · `getFilmScript`; then `playMovie` · `wait` · `screenshot` (stills of it).
9. **The teaser** — see "The teaser, to be made" below: recorded with `record` / `getRecording` (WebCodecs, VP8, on
   the movie's own clock), cut from the stages above as they are run.

## The film's script (the place's movie)

Look: Warm grade, grain 0.12, vignette 0.35 (each shot's camera: depth of field at f/4, bloom 0.5).

| Beat | s | What happens |
|---|---|---|
| The search | 9 | Jonas down in his hall (`put`, downed). Lena: "Kaya — search!" Kaya runs into the yard, nose down (`run`, sniff); Lena signals, Tom and Ravi follow her, Ines to the radio by the track. At 3 s Kaya through the door to the hall (`walk`), barking at him. At 6.5 s Ines: "Control, the dog has a find. Ground floor, the hall." |
| First aid | 9 | Lena runs in and kneels at him (`walk`, firstAid); Tom crouches beside her; Ravi at the door. At 2.5 s Kaya sits by him (`put`, sit); Lena: "Good girl. He's breathing — bleeding from the leg." |
| Out of the house | 12 | Tom lifts him (`play` liftCasualty, Jonas lifted), carries him out to the yard (`walk`, gait fireCarry; Jonas carried), Lena beside them, Kaya out to the yard; at 9 s Ines: "Casualty out. All of the team out." |

| Shot | Camera | Lens, move | On the timeline |
|---|---|---|---|
| Cam 1 · the yard | from the track, low | 32 mm, dolly 3 m | 0–5 s |
| Cam 2 · the door | at the yard's edge | 45 mm, static | 5–9 s |
| Cam 3 · the hall | inside, by the door | 28 mm, handheld 0.15, a dissolve in | 9–18 s |
| Cam 4 · out | the yard, the house behind | 40 mm, truck −2 m | 18–30 s |

## The teaser, to be made

**The idea** (the user, 2026-12-11): the whole build-up at a quick pace, like a LEGO build or a construction
time-lapse — from the plan to the finished model. Every step is seen happening in the editor (its panels, the brush,
the selection, the gizmo), but fast: each step a second or two, sped up where it repeats, cut on the beat. Then the
best of what the engine can already do, from showcases chosen later.

**Style**
- The look of a build film: it opens on a blueprint (the film look `blueprint` of PLAN3 EL: ink lines on blue paper)
  and each part "materialises" out of its plan into its finished look — the blueprint wiping to the real render, the
  way an instruction booklet's step becomes the brick.
- The editor in view for the build acts (its UI showing, the cursor and its tool visible); full frame and in-game
  for the finale.
- Time-lapse: repeated strokes and placements at 4–16× (speed ramps, PLAN3 EL), the camera turning slowly round the
  piece as it grows (a turntable for the agent, a crane round the land), a hard cut or a quick wipe between steps.
- Step titles small in a corner, like a booklet's step numbers ("1 · the shapes", "2 · the skeleton", …), the act's
  title large and short.
- About 60–90 s in all; 1280 × 720 at 30 fps (1920 × 1080 when the machine allows); music and the build's own sounds
  (clicks, the brush, the bricks of the walls landing) to be decided.

**Act 1 — one agent, from a shape to a person** (about 25 s; on the Rig's stage, a turntable)
| Step | s | What is seen | MCP calls |
|---|---|---|---|
| 0 | 2 | The blueprint of a human: front and side outlines, the proportions marked | `showAgent` { view: blueprint } *(to build)* |
| 1 | 2 | A single simple shape (a capsule) | `designBody` { reset } · `showAgent` { shapes, one } *(to build: from one shape)* |
| 2 | 2 | The shapes multiplying onto the bones: a mannequin | `showAgent` { shapes } |
| 3 | 2 | The skeleton: the bones lengthen and settle to her proportions | `designBody` { bones } · `showAgent` { skeleton } |
| 4 | 3 | Muscle, group by group, growing on the bones | `designBody` { muscle } · `showAgent` { muscle } |
| 5 | 2 | Fat and posture | `designBody` { fat, posture } |
| 6 | 3 | Skin, sculpted with the brush (the strokes sped up), the details | `sculptBody` · `designBody` { skin } |
| 7 | 3 | The face sculpted and the eyes, the hair groomed strand by strand | face brushes · groom brushes (PLAN3 FT) |
| 8 | 3 | The garments cut on her: panels, seams, draped | `dressAgent` · garment panel tools (PLAN3 FT) |
| 9 | 2 | Kit, skills | `setAgentKit` · `setAgentSkills` |
| 10 | 2 | She comes alive: rigged, a step, a look round | `showAgent` { clip } |

**Act 2 — the team and its world, step by step in the editor** (about 30 s)
| Step | s | What is seen | MCP calls |
|---|---|---|---|
| 11 | 3 | Her team built the same way at 16× (three people side by side growing together), the dog | `newAgent` · `designBody` { random } · `setAgentLooks` · dog |
| 12 | 2 | The group made: they line up | `makeGroup` |
| 13 | 2 | A blank scene: a flat plane on blueprint paper | `newScene` |
| 14 | 4 | The terrain shaped stroke by stroke: the hill rising, the valley, the pond dug | `paintTerrain` (strokes) |
| 15 | 3 | The ground painted, the forest planted patch by patch | `paintTerrain` { paint } · `placeForest` |
| 16 | 5 | The house built like a model: its plan drawn on the ground, the walls rising course by course, the roof, the windows, the furniture placed | `placeObject` { furnishedHouse } with a build animation *(to build: an object's construction played in order)* |
| 17 | 3 | Light and weather set: the sun swinging to evening | `setTime` · `setWeather` |
| 18 | 4 | The team placed and walking in | `placeGroup` · `play` |
| 19 | 4 | A few seconds of them at work (the search, the dog) | `playMovie` |

**Act 3 — what the engine can do** (about 20 s; full frame, in-game)
Highlights from existing showcases, chosen later by the user: the best photoreal and spectacular shots (for example
the sea and the storm, fire, the city, the dragon, water works, the cenote's light, the battle formations), each
2–3 s, ending on the title.

**To build before it can be made** (filed as [FEAT-1](../plans/features-plan.md#open-requests)): a blueprint view of an agent and of an object; starting
an agent from one shape; an object's construction played in order (a house's plan → walls by courses → roof →
fittings; usable for any building); recording the editor's UI with the view (today `record` takes the canvas only);
and the showcase highlights picked by the user. (The time-lapse speed per shot is in: `record { speed }` sets how
many seconds of the work go into one second of the movie, and `record { action: 'speed' }` changes it at a cut.)

## What the screenshots show

docs/showcase/shots/: the land and the house (01-, 02-), her skeleton, muscle and bare skin on the Rig's stage (03-),
her face and her garments (04-), Ravi (06-), the team at the farmhouse and the film's first shot (07-, 08-), a teaser
frame (teaser-p05). Judged against photoreal: [AAA-1 … AAA-8](../plans/AAA-plan.md#8-backlog-absorbed-from-the-todo) (the old TODO's "The MCP test drive's look, against photoreal").
