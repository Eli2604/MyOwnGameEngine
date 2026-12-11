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
card); the teaser is public/media/rescue-team-teaser.webm.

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
9. **The teaser** — `record` { start: 1280 × 720, 30 fps, 3.5 Mb/s } · titles (`record` { title }) · `setCamera` and
   `wait` { orbit, dolly } on the land and the house · cuts (`record` { pause } … { resume }) to `showAgent` for each
   step of her body · the team · `playMovie` · `record` { stop } · `getRecording` in pieces → the .webm.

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

## The teaser's shot list

| # | s | Shot | Title |
|---|---|---|---|
| 1 | 4 | The land from high in the south-east, orbiting in | Built through MCP |
| 2 | 3.5 | On, lower | The land |
| 3 | 3.5 | The house from the track | The house |
| 4–10 | 7 × 2.4 | Lena on the Rig's stage, orbiting: simple shapes · skeleton · muscle · skin and the brush · face and hair · garments · kit | each step's tools |
| 11 | 4.2 | Tom, Ines, Ravi, upper | Her team |
| 12 | 22 | The place's movie: the search, first aid, out of the house | At work |
| 13 | 3.6 | The last frame | Search and rescue at the farmhouse |

## What the screenshots show

docs/showcase/shots/: the land and the house (01-, 02-), her skeleton, muscle and bare skin on the Rig's stage (03-),
her face and her garments (04-), Ravi (06-), the team at the farmhouse and the film's first shot (07-, 08-), a teaser
frame (teaser-p05). Judged against photoreal: docs/TODO.md "The MCP test drive's look, against photoreal".
