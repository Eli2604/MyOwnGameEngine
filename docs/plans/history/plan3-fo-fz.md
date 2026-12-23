# Plan 3, phases FO–FZ (history)

*History: this is part of [Plan 3](../PLAN3.md), split by phase group; the index of all phases is in [the history](README.md).*
*Before: [Plan 3, phases FA–FN](plan3-fa-fn.md). After: [Plan 3, phases GA–GQ](plan3-ga-gq.md).*

## Phase FO — The round-5 look problems: the hands at the aimed pistol, water on the land, the terrain showcase

(Branch `backlogLook`; docs/TODO.md "Known problems", the browser check round 5 of 2026-12-02: first person, water
on the land, the Terrain CW showcase.) Each was looked at again in a headless GPU Chrome before anything was changed,
the same cameras before and after (%TEMP%\claude\backlogLook-work\shots\). Several had been fixed on 2026-12-02 by
the round-5 fixes (fixR5render) without the TODO being struck; what was left, each in the shared code:

- **First person, the pistol aimed** (walk/viewModel.js `ELBOW_PISTOL`, `VM_HOLD`): the elbows were back towards
  the eye and only a little down, so both forearms ran along the line of sight over the hands: the sleeves filled the
  lower third of the view (13 % of it, measured on the sculpted figure in node: `buildViewModel` rasterised), the
  pistol's back a sliver over them. They fall away to the lower corners now (down and out), the pistol at 0.56 m: the
  hands and the grip over a V of sleeves (~8 %). The gloves, both hands at the hip, the pistol's shape and the readout
  low on the left were already right (5f7f7d2e, ET); the same on medium and high (the finer sculpt only on high and
  ultra). test/playerView.test.js.
- **Water on the land** (render/rainPuddles.js): the sheet was one smooth surface already (bc6b774e), but a plain
  filling or draining has its columns wet and dry by turns and drew as squares; `puddleSheet` now also draws a rim of
  the dry columns round the wet (their outer corners on the ground, no water: `cover` 0), the sheet fading out across
  it: one sheet, soft edges. Its light is the shared water look (render/waterOptics.js): with the scene copied behind
  the water (`wRefrOn`), the ground under it bent by Snell's law and dimmed and tinted over the light's path by its
  depth, its own scattered colour where deep, the sky and the scene in it by Fresnel; drawn straight to the screen, the
  same as one blend (its body by its depth, where it had been a dark film half let through at any depth). The earth it
  carries is its turbidity; only near the most a flow carries (RUNOFF.maxConc) is it drawn as wet earth (from a
  quarter of that it had been opaque brown: the water works' surge, a fifth earth by volume, read as mud or gravel);
  its foam in streaks along the flow, not flecks. test/rainPuddles.test.js.
- **The grey see-through V at high tide** (render/waterSurface.js `drownedBySea`): at a spring tide's high water on
  terrainWater the sea's surface stands over the river (3.1 m over its 2.25), and the river's own sheet was drawn
  under it, the channel's V seen through the sea's. Water of the scene's own under the sea's level is left to the sea
  (not a ship's own sea: what floods in a hull is drawn); the sheet is made again as the tide moves by 5 cm.
  test/oneWater.test.js. The low tide's canal between meadows was the shore skirt's (85dffc58): seen, the sea to the
  horizon.
- **The snow peak's dotted band** (render/snow.js `SNOW_LAND`): rows of diamond holes along the steep peak's
  terraces, the rock through them: the snow's quads were joined over steps of two voxels at most on the ground; on the
  land itself (rock, earth, sand, ice: not a tree's wood) over steps of up to four now, the snow on the drawn slope. Not
  over a wall. test/edgeSnow.test.js. (The stair-steps went with the glacier as firn, 39c3f12a; the outlines on the
  crowns with `groundTopAt`, 99ad4946; the patches' edges with the pebbles as gravel, 1acb62a8: all seen.)
- **The volcanic area's grey slabs** (render/pbr.js): its tephra was drawn as the fire's soft grey ash, which is no
  ground layer, so its terraces stood as pale flat slabs round the cone; drawn as gravel now (loose stones on the
  ground's smooth field), dark by its own colour (`TINT_OF_SIM`). The glow from the cracks was 39c3f12a.
  test/terrainCharacter.test.js.

**Costs** (medium, headless GPU Chrome, mean over 40 frames; ms noisy there): the ricochet range in first person 62 →
61 draws, 503 k triangles either way; terrainWater's flood 80 → 81 draws, 1.367 → 1.380 M triangles (+1 %: the rim),
waterWorks' yard 242 → 241 draws, 2.61 → 2.59 M; the Terrain CW showcase's snow peak 209 draws either way, +1.5 k
triangles (0.04 %). No new draw, texture or pass; the sheet's one more vertex attribute.

**Left.** The water works' surge is a mudflow in the simulation (sim/runoff.js erodes the yard's grass to ~20 % earth),
so it is drawn as very muddy water: tan, the sky in it only at a low look. The gloves at the aimed pistol read as smooth
coyote mitts, not fingered hands. On terrainWater a spring tide's high water (3.1 m) drowns the whole plain (2.5–2.75 m):
the scene's land lies under it.

## Phase FP — The backlog verified

(Branch `backlogVerify`; docs/TODO.md "Known problems", "Next" and "Verification". Beside it FO, the look items of round 5.)

The older backlog checked against the code and the browser before new work: what later phases had done struck with where,
what is still open given its status, the features only ever tested in node looked at in headless Chrome (each scene loaded,
the camera placed in the sim's frame, events and probes run from the page, captured), and what was found fixed where the
cause was local or written down as its own item.

- **TODO's known problems:** "One engine for all scenes": the event list (DZ), the renderer lifecycle (EA), the dynamic
  lights (EA; no `PointLight`/`SpotLight` made outside render/lightRig.js), the random numbers (DZ; but sim/treeDetail.js's
  own LCG), the glass shards (EA) and the quality tiers (EA; the metre LODs left) struck; only *Poses and frames* open. The
  headers whose items were all done struck: armourRange (the sand's marks: DT's `trackGround`), arena and dojoYard, the
  stability hazards, dunes, rainyYard; Next 4, 9, 10, 14 and 19.
- **Fixed:**
  - *Waves over a village street* (sim/waveSpray.js `findWaterline`): the sea at the still level was seeded from every
    empty cell at the world's edge, covered or not; in the harbour village a void under the ground reaching the west edge
    was taken for the sea, its sides for faces, their surges over the street ("A wave breaks over you!" in the walk). Seeded
    now only where open to the sky; under a pier or a quay's deck is still joined to the open water.
    test/waveSpray.test.js "a void under the land that reaches the world edge is not the sea" (fails on the old code).
  - *riverPatrol's opening camera* stood in a tree's crown, its leaves filling the view: moved to (63, 8, 58), the camp,
    its fire, the patrol, the river and the jetty in the frame.
- **Seen** (captures in %TEMP%\claude\backlogVerify-work\shots\): winterPass's cars lapping (the exhaust, the van in the
  side wind, the bridge; the hill road still stepped: its cause written in the TODO), winterMorning's yard; the sound
  paths in the walk (a board's creak from `stepOnBoard`, a case's tick from a `brassTick`, the suppressed and the open
  report: the scene's AudioContext running, each mix call made, no errors); squadRange's cases lying on the ground and the
  walls (120 after 25 s, 415 ticks; no magazine dropped yet); Groups: the stage, Place (the panel the group's), Play with
  its men; the great forest's opening view (on the path; no dark band in the fog at medium), its 60 animals; the spider
  forest's web and cocoons, the ape glade's troop; the sea battle at its start and at ×40 (12 minutes in: both ships drawn
  whole, crews, sails); the city's road markings, crossings and gravel roofs; the reef from above; faceGallery's and the
  tavern's faces close up (the crying and the scarred sitters as designed); the smithy.
- **Found, written down** (TODO "Found by the backlog's browser check"): a scene with people rebuilt by an edit draws its
  voxel cubes for 10–30 s while its surface meshes again; the sea battle's opening view (specks a mile apart) and a ship not
  drawn 3.9 km out; faceGallery's sitters' forearms through each other, their shirts' holes (Cloth); a harbour's water is
  the open sea's (the overtopping surge on the village quay).
- **Not reached** (left in the Verification list): sculpting with the bare body and the wheel zoom, the new bikes, Objects'
  import and export, the dog's scent (no scene shows it), voyages and a shipyard repair, the intro at speed, the forest
  floor, hail, the castle's court, the submarine, the feast, the scanned sets close up, the discrete GPU, most of the
  older list.
- **Wanted, noted only:** automated screenshot comparisons and frame-time budgets per scene; a profiler view in the app.

**Tests**: test/waveSpray.test.js (12), test/hullSpray.test.js (11).

**Browser**: every scene above loaded in headless Chrome with no page errors; after the fixes riverPatrol, tavernInside's
walk, `?scenario=windowEntry`, `?scenario=dunes` and seaSpray load with no page errors (`sceneReady` ready).

## Phase FQ — The feathers modelled as the fur is: barbs, shells, light through the vane

(Branch `featherFur`; docs/TODO.md item 32's "To reach AAA", the user's words "to get it to AAA the feathers need to
be somewhat like the fur modelled". The API: [walk-through-and-creatures.md "Feathers"](../../engine/walk-through-and-creatures.md#feathers-plan3-fk).)

FK's feather cards were flat, hard-edged painted shapes: no light through them, no shadows, the head bare, the
coverts round discs, the raptor's arm the panel's blocky cells. FQ makes each card a feather the way the fur is
made, on FK's ladder and in FK's one instanced draw; nothing beside the engine: the fur's shading chunks
(render/furShade.js `FUR_FRAG_LIGHT`, `FUR_FRAG_COLOUR`, `CREATURE_WX`), the material from render/materials.js
(`matUnique` + `patchShader`; its shadow a `MeshDepthMaterial` patched the same way), culling by
render/culling.js `cullDynamic`, the tiers in render/quality.js.

- **The barbs** (render/feathers.js `featherCut`, in the fragment and in the shadow's): a rachis (paler, stout on a
  flight feather, narrowing to the tip) with its barbs grown along both vanes as strands slanting tipward at ~45°,
  hooked by their barbules into a closed vane. The vane **splits** open between two barbs (a V from inside the vane
  to its edge) here and there, more where ruffled and after a hit (`featherStep`'s `split`: +0.8 a hit, +0.12 a
  hard landing, zipped again over ~25 s, ~2.5 s while it preens); its edge **frayed** barb by barb; a contour
  feather's root loose down; **the down** all loose curling strands; **wet** barbs stuck into clumps a few to a
  vane (seen at any range), the vane open between them. The barbs are drawn by their size on screen (`fwidth`)
  and only on the nearest birds (`barbDetail`: the nearest `near` card birds within `barbs` m × √ its length,
  faded over the last 30 %); farther, FK's faint streaks.
- **The shape by kind**: a flight feather's narrow leading vane, an outer primary's emargination (stepped in at
  half its length), its trailing vane notched; tail feathers long with near-even vanes; coverts and contour
  feathers narrow at the root (under the row in front) widening to a broad rounded tip, a covert never wider than
  0.6 of its length (no discs); the card arched across (a contour feather cupped most) and bent along, its normal
  with it (4 × 5 quads, 40 triangles).
- **Shells** (the fur's way, render/furGroom.js): on those nearest birds their body, head and neck feathers and the
  down are drawn again `shells` times, each lifted along its normal (to 1.2 % of the bird's length), only the
  barbs' strands and fewer the higher: the plumage has depth at its edges.
- **The light**: the fur's anisotropic highlight along each barb (two lobes) and its scatter; its wet (darker,
  glossier) and snow (`CREATURE_WX.y` on the backs); **light through the vane** by its kind (a flight feather's
  most, the down's least) and its colour (dark, melanin-laden feathers far less, the rachis none), most looking
  into the light: a wing glows against a low sun; **structural colour** (a thin film's by the angle seen:
  `plumageOf` `iri`, `iriHue`, `neckIri`, `neckHue`, `tailIri`): a starling all over with a green neck, a crow's
  blue, a swallow's steel blue, a pigeon's neck, a cock's sickles; each feather a little its own shade; a small
  bird (< 0.32 m) a faint rim of the sky's light against the grass.
- **Shadows**: on high and ultra each feather casts its own (its shape, splits and clumps in the shadow map; the
  shells none).
- **More feathers** (`featherLayout(…, extra)`, the tier's `head`): the median and lesser coverts in rows over the
  arm and the marginal coverts along the hand, the underwing's coverts (face down, their own colour `underC`,
  tucked away folded), the head's small feathers (none over the eyes or the beak's root; a great tit's white
  cheeks and black cap, a robin's orange face; the head under them takes their colours: render/animals.js
  `uHeadC`, `uHeadT`) and the neck's two rings. The arm's panel is shaded by feather, not by a grid of cells, and
  has more steps along its span (8 and 10).
- **The wind's way** (`featherStep` `wdx`, `wdz`, `windK`, in the bird's own frame, eased): it lifts the body
  feathers it gets under (from behind), lays them flat from ahead, leans them over downwind; the down shows where
  it gets under. The cold lifts them less than FK (the fullness of the body shows it).
- **The pool** packs the card birds one after another (FK drew a fixed 260 a bird, empty ones scaled to nothing),
  then the shells: `featherCap` = `birds` × 400 + `near` × `shells` × 220.
- **The ladder** (render/quality.js `feathers`, ultra / high / medium / low / lowest): `head` yes / yes / yes / no /
  no; `barbs` 14 / 9 / 5 / 0 / 0 m (× √ the bird's length); `near` 4 / 3 / 1 / 0 / 0; `shells` 2 / 2 / 1 / 0 / 0;
  `shadows` yes / yes / no / no / no; FK's `cards`, `birds`, `contour`, `shade` as they were.
- **The phoenix's pillar** (models/phoenixPerch.js) is polished marble: sim/materials.js `marble` (white, grey
  veins; like limestone in a fire), render/patterns.js `marble` (clouded, veined, flat relief), not FK's dressed
  limestone blocks that read as brick.

**Cost** (headless Chrome on the laptop's GPU, 1280 × 720, the machine shared with other agents' runs: the draws and
triangles exact, the milliseconds noisy). In the aviary looking over the yard and the hedge (9 birds within the card
reach on ultra and high), the cards on and off in one page (the shells, a pool of their own, stay on in both: they add
40 triangles each, in the eye's pass only):

| tier | card birds | cards | shells (near birds) | draws on / off | triangles on / off |
|---|---|---|---|---|---|
| ultra | 9 | 3412 | 1200 (3) | 412 / 402 | 7.10 M / 5.73 M |
| high | 9 | 3412 | 800 (2) | 414 / 402 | 7.14 M / 5.50 M |
| medium | 4 | 1220 | 122 (1) | 338 / 336 | 4.98 M / 4.88 M |
| low | 2 | 302 | 0 | 152 / 150 | 3.61 M / 3.58 M |
| lowest | 0 | 0 | 0 | 144 / 144 | 3.57 M |

A card is 40 triangles (FK's 24), a bird 150–400 cards with its small feathers: the eye's pass carries 3412 cards in
136 k triangles; on ultra and high the cards also go into every shadow pass (their own shadows), which is most of the
+1.4–1.6 M. Medium and low have no feather shadows: +2 draws, +24–97 k triangles. FK's same view: +2 draws, +101 k
triangles on high. The flock far off: no bird on the card rung, 0 cards. The feathers' CPU a frame (node, 12
buzzards on high / 24 eagles on ultra): 1.4–2.8 / 2.2–4.3 ms by the run, wind or still (FK 0.6 ms for 12 birds); a body feather's lift is rebuilt on its bird's turn every third frame, so a gusty wind does not rebuild them
all each frame. In the browser 0.5–10 ms by the run (the machine loaded).

**The look** (featherFur-work/shots: `b1-*`, `b2-*` before (the base's files served beside, the same page and
cameras), `a1-*` … `a4-*` after; FK's cameras and closer ones): close up the vanes are fibrous now, barb strands
catching the light, split and frayed at their edges, and the eagle's body reads as feathers rather than FK's painted
discs; the head is feathered (a robin's orange face, the eagle's golden nape) instead of a bald painted sphere; seen
from under against the low sun the wing glows warm with its bars showing through, where FK's was a dark silhouette;
the arm's grid of cells is gone under the small coverts; the pillar is marble. **Not AAA yet**: at a metre the
plumage still reads as layers of like cards (rows banded by their lift and shading, a shingled look on the small
birds), with no occlusion between the layers; from above the eagle's small coverts read as rows of planks; a few
feathers at the back of the crown stand out; the iridescence is subtle in the aviary's dusk light; small birds are
still hidden by grass taller than they are.

**Tests**: test/feathers.test.js 15 (FK's 9 and 6 new: the ladder's new rungs and `barbDetail`, `featherCap`; the
small coverts, the underwing coverts face down, the head (none over the eyes) and the neck, coverts never round;
the split and its zipping, the wind's way; the wind parting them by its way; structural colour and light through
by species and place, the underwing's and a tit's head colours; the pool packed with its barbs and shells, the
shadow by the tier, the shader's chunks found in three's colour and depth shaders). One file at a time: feathers
15, animals 17, animalLife 16, phoenix 7, phoenixrig 7, forestCreatures 9, materials 7, qualityTiers 15, culling
16, drawCalls 11, scenes 6, sceneFiles 12, projects 12, worldSurface 16.

**Left**: the plumage as layers of cards (a groomed feather coat, the cards' sizes and directions by feather tract,
occlusion between the layers, would be the next step); the small coverts' plank look from above; the feather shadows
in every shadow pass (a shadow-only pool of the nearest birds' cards would cut most of the +1.4 M triangles); the CPU
of the cards' matrices (the lift in the vertex shader would cut it); no magpie and no mallard (their sheen is ready in
`plumageOf`); no moult, broken or shed feathers; no preening through the beak (it only zips the splits faster); the bat
stays bare; chickens cannot flutter up; small birds in tall grass.

## Phase FR — The MCP test drive: a scene, a person and a team built by an AI client, and their teaser

The user's request: test the MCP on the laptop as an AI agent would: sculpt a human from the simple shapes to a high
resolution body, give it a skeleton, muscle, grooming, cloth and garments; rig it, give it skills, put it in a new
group with similar people and a dog working together, animated; make a teaser movie of it; keep the script and the
movie in the repo; fix what is in the way. And: the terrain and a house built through MCP too, in the movie; the look
taken towards AAA.

**The client** (scripts/mcp-showcase.mjs, its stages scripts/mcp-showcase-stages.mjs): starts scripts/mcp-server.mjs
over stdio as any MCP client does (initialize, tools/list, tools/call) and drives the editor only through its tools;
the page opened (with `--cdp`, a headless Chrome) and connected through the Assistant pane's own fields, as a user
does. Its stages: the land (newScene, a terrain's areas, brushes, forests, the weather), the house (a furnished
farmhouse), the body (the simple shapes, the skeleton's proportions, muscle per group, fat per region, posture, the
brush, the skin), grooming and garments (looks, groom, face, clothes by patterns, kit, voice), the rig and skills,
the team (three people drawn from her family of bodies, a Malinois, a casualty; a group), the team placed at the
house, the work (the film's script and its camera shots), and the teaser recorded. The script and the calls per stage:
docs/showcase/rescue-team-script.md.

**The gaps met, filled as tools** (src/editor/assistantStudio.js, in the one table of src/editor/assistantTools.js;
previewed, one undo step each; test/assistant.test.js): newScene, loadScene, exportScene; newAgent, deleteAgent;
designBody (sim/bodyDesign.js's handles), sculptBody (the sculpt mode's brushes at a bone seen from a side), setAgentLooks
(groom and face merged), listLooks, dressAgent (sim/clothPattern.js templates), setAgentSkills, listSkills; makeGroup,
placeGroup; showAgent (the layers from the simple shapes to dressed, the far and the close rung, shots), setCamera,
listPeople, groundAt; addShot, playMovie; record (WebCodecs VP9 on the movie's own clock, paused for cuts, titles over
it: src/cinema/recorder.js, src/cinema/webmWriter.js a small WebM muxer), wait (until the scene is all in, the camera
orbited or dollied), getRecording.

**The bugs met, fixed**:
- The screenshot tool in the Rig took the paused world's canvas, not the Rig's stage (now the view shown).
- A library edit by a tool did not show on the Rig's figure (the Rig read the library again but kept the figure); then
  every library edit re-made the shown figure, even another agent's (a minute at the full rung: the bridge timed out).
  Now: the changed agent shown again; a body change set live in the open sculpt mode; the others left alone.
- The far rung's meshes swapped onto the sculpt mode's bare body lost its legs (the far rung only on the figure as drawn).
- A film could not cast a dog (cinema/filmScript.js agentNamed: the dogs after the people; sim/dogs.js holds its own
  AI off while the film has it). test/filmScript.test.js.
- The skill tree's closed ring spilt out of its square with a seventeenth discipline (editor/skillTree.js: its circles
  sized to fit). A search-and-rescue discipline (src/ai/skills.js: searching a building, triage, handling a search dog,
  leading a rescue).
- A rescuer made from a soldier kept his plate carrier with no armour in his kit (a soldier's sculpt bakes it over
  him): the client makes her from the civilian.

**Made**: the scene `rescueTeam` (src/scenes/rescueTeam.js, the example and its showcase card: 75 cards); the teaser
(taken out of the repo 2026-12-11; the new teaser is planned in docs/showcase/rescue-team-script.md) public/media/rescue-team-teaser.webm (58.7 s, 1280 × 720, 30 fps, VP8 at 3.5 Mb/s, 21.9 MB, 1761 frames, on the movie's
clock: the Rig's shots drawn at about the real rate, the world's at about 4 frames a second in headless Chrome, a smooth
30 fps either way). The tool table: 39 → 62 tools (and the bridge's bridgeStatus).

**Also fixed on the way**: the Rig's stage a photographer's grey studio (the saturated blue over sand made every
close-up a toy); a new Rig figure wears its own kit's armour; the assistant's ground height over a terrain's shell, not
in its hollow; addShot's cameras blur along their own move (the frames-before blur ghosted the walking cast); playMovie
on the world as it is (restart false: no voxels while its surface meshes again); the recording in VP8 by default.

**The look, honestly**: far from photoreal: docs/TODO.md "The MCP test drive's look, against photoreal" (faces, skin,
hair, garments, the world, per area).

## Phase FS — Areas side by side: walked and driven across, the one next door drawn as if close

(Branch `seamless`; docs/TODO.md Next 52 (now [ENG-13](../engine-plan.md#seamless-areas-and-streaming)), "Later: larger worlds streamed in seamlessly"; docs/engine/world-and-places.md
"Areas side by side".)

A world of places (the Port city, the Fantasy world's isle, the lake house and its neighbours) was a set of zones you
went between by a signpost, a hatch or a click, each edge a wall; the area next door was drawn from its stand-in and,
unless the camera was nearly over it, its coarse voxels. Now:

- **The rules in one module** (sim/areas.js): the areas of a scene's zones (in the open, with an origin; not insides),
  which one a point is over, a border crossed once 5 cm past it into the area beside (back the same way: no flicker),
  an edge with an area behind it open, what crosses moved into the next frame (a point; a car with its motion, its
  people, its voxels cleared where it was), the schedule by the camera's distance (drawn in full / coarse / stand-in;
  running at a lower rate / parked), the far areas let go within a memory budget.
- **One table** (render/quality.js `areas`, read through LIVE): per tier how many neighbours are drawn in full and
  within what distance, past what distance only the stand-in, within what distance a built neighbour's simulation runs
  and how often, and the memory built areas may hold.
- **Open edges** (`w.beyond`, main.js `areaBeyond`): the world that runs answers for the ground past its edge
  (sim/ground.js `groundAt`), the cars' collisions (sim/cars.js `hardIn`) and the walk's edge (walk/walk.js `blocked`)
  from the area beside it, built (ahead, in the worker) or kept; one not built yet is asked for and the edge holds
  until it is.
- **Crossing** (main.js `followBorder`, `crossBorder`): on foot or at the wheel, past the border the next area becomes
  the one that runs (`activateZone` keeping the camera in the world), you and your car carried into its frame with
  your motion; its surface as the scenery built it in full taken by the view's (render/worldSurface.js `adopt`), the
  surface of the area left given to the scenery (no meshing again either way). Trains, the frigate and the jet keep
  their own carrying.
- **Drawn as if close** (render/scenery.js): by the schedule, the nearest neighbours within the tier's distance drawn in
  full (their smooth surface, props, trees, torches, doors), however small on the screen; the size ladder as before
  beyond it; past coarseFar the stand-in.
- **Near neighbours run** (main.js `runNeighbours`): a built neighbour within simNear steps simHz times a second (one
  step, one area a frame, not on a frame already over); the others parked as they were left.
- **Memory** (main.js `trimAreas`, once a second): the worlds built ahead get 60 % of the tier's memMB
  (sim/prebuild.js maxBytes: 600 MB on medium, as before); areas left and parked past dropFar are let go, the farthest
  first, while over it (disposed; built again from the scene on a return, what happened there lost); their drawing
  freed with them (render/scenery.js drops an item whose world went).
- **The crossing's own cost** (the change of world is still a change of the view's renderers): timed per part
  (`window.fire.areas.marks`, the view's `setWorldMs`, each renderer's `lastMs`); the island group's heights round the
  area you are walking into sampled ahead a few ms a frame (render/archipelago.js `prepare`, `pump`: 423 ms in the
  frame of the crossing before, 30–48 ms after), the panels made again a frame or two later, one a frame; the island
  group's land not drawn over the area beside drawn in full (`setOther`: it z-fought with its own ground).

**Measured** (headless Chrome on the laptop, medium, under load from the other agents: a normal frame 50–66 ms; the Port
city's harbour ↔ highway border, walked three times): the crossing's own work 679 → 215 ms (the first, its surface not
in yet), 191 and 152 ms (its surface taken as drawn); the worst frame within 1.5 s of a crossing 433, 533 and 333 ms
(the frames after the crossing: the area left's scenery built, the shaders of the next). Of the 152 ms: the view's
setWorld 135 (its trees 47, the sea 32, the island group's mesh 30, the smoke's 6), the stand-ins 16. Memory over the
walk: JS heap 1.05 → 1.21 GB, the two built areas 187 MB of grids, the worlds built ahead 385 MB, nothing dropped (both
within medium's 1000 MB). Not yet within twice a frame: see "Left".

**Found**: the Port city's city stands a metre over the land and the highway (its streets one voxel over its ground
layer, whose top is at the land's level: models/portCoast.js CITY, rail/line.js "the cities' level is a metre over it"),
so on foot or by car the highway ends at a 1 m kerb into the city; written in the TODO, not changed here (the railway's
tracks and stations are laid by that level).

**Left**: the crossing under twice a frame (the view's trees, sea and island group made for the next area ahead, or kept
per area as the surface is; the scenery of the area left built without a long step); the neighbours' people (the far
crowd's rungs for a neighbour's crowd), their water's surface and their lights in full; projectiles in flight carried
across (they stay, and go on at the near rate, in the area they were fired in); a car only when it is a plain car or
another the view draws by its mesh, and none crosses into an area whose ground is not level with it (the city's kerb);
the city's metre; the Fantasy isle's crossings checked in the browser (the gaps bridged, tested in node only).

**Tests**: test/seamless.test.js (9: the areas, a border crossed and the edge holding, a gap bridged, the player's and a
car's hand-over, the ground and the collisions past an open edge, the schedule, the near rate, the memory budget, the
tier table); test/scenery.test.js (the size ladder with the tier's distance kept short).

**Browser** (headless Chrome, medium): portCity (walked across harbour ↔ highway three times), fantasy, carrier, officeMovie, `?scenario=windowEntry` and `?scenario=dunes` (no zones) load with no page errors (`sceneReady` ready). A neighbour's full surface comes in at ~2.5 chunks a second on the loaded laptop (its samples gathered on the page's thread, 4 ms a frame: the highway's 125 chunks in ~50 s), so walking up to a big area quickly you see its coarse level first; shots in %TEMP%/claude/seamless-work/shots/ (c5-*: the crossing, lk1-*: before and after).

## Phase FU — Areas side by side, finished: the crossing made ahead, the neighbour's life, what flies over, the city's kerb

(Branch `seamless2`; docs/TODO.md Next 52 (now [ENG-13](../engine-plan.md#seamless-areas-and-streaming)); docs/engine/world-and-places.md "Areas side by side"; performance-and-rendering.md
"Areas side by side". The user: "finish the seamless areas".)

FS left the crossing at 150–215 ms of work and 330–530 ms worst frames, a neighbour's full surface at ~2.5 chunks a second,
a neighbour without its people, water and lights, rounds stopping at the border, the Port city's 1 m kerb. Now:

- **The area you walk into made ahead** (main.js `prepareNext` → render/view.js `prepareWorld`, a few ms a frame while you
  are within 40 m of its border, one part after the other): its props (render/props.js `prepare`: built off the scene by a
  renderer of their own, a prop a step, kept as a place left is), its trees and grass (render/trees.js `make`/`prepare`: a
  tree or a patch of grass a step, into a group off the scene), their programs compiled ahead as this scene draws them
  (`precompile`), its sea (render/ocean.js `prepare`: its mesh from `geoFor`, kept by its size; its depth in buffers of its
  own, a few rows a step, `depthSteps`), the island group's mesh with its heights (render/archipelago.js: its normals a
  frame after its heights, ahead too). setWorld takes what was made; the area left keeps its trees, props and smoke
  points built (keepPlaces), so walking back is no rebuild either. The grass fur's patches are kept by their count
  (render/grassFur.js), the sea's mesh made from typed arrays.
- **An area you are near and not built yet** is asked for first and not let go as small on the screen (main.js
  `prepareNext`, `updateProxies`): its edge holds until it is built.
- **The crossing's frame**: only the places' list in the new frame (main.js `updateProxies(true, light)`; what is to be
  built ahead, each a measured description, the next frame), the surface's shading memo kept across worlds
  (render/worldSurface.js `memo`: ~50 MB made and cleared in the frame before), its chunks hashed against the voxels a share
  a frame (`findDirty`, `hashMs`: the whole harbour at once before, and whenever a world's shape changed).
- **The area left drawn without a long frame** (render/scenery.js): its props a prop a step (`setWorldSteps`), merged one
  a step, its trees and grass a tree or a patch a step.
- **A neighbour's full surface sooner**: a coarse chunk's fine samples sent as they are and made coarse in the mesh worker
  (render/mesher.js `coarseSamples`), the gathering on the page's thread 8 ms a frame near the area, 4 more with room in the
  frame (was 4).
- **A neighbour's life** (render/scenery.js `neighbourLife`, the tier's `people`, `peopleFar`, `lights` in
  render/quality.js `areas`): its people as the far crowd's figures (render/crowdFigures.js, the ladder's last rung; placed
  five times a second), its ponds' and channels' water (render/waterSurface.js InlandWaterRenderer; the sea is the one sea),
  its nearest burning torches and fires lit by the light rig (render/lightRig.js `requestLight`).
- **What flies over the border** (sim/projectiles.js `carryFlying`): an arrow, a bolt, a grenade, a stone, a canister, a
  rocket (sim/explosions.js) or a tank's shell (sim/tankGun.js: its tracer a new shot from the edge) out over an open edge
  goes on in the area beyond, in its frame, with its motion; there it flies at the full rate whatever that area's own
  (main.js `flyNeighbours`: its projectiles and shells stepped, nothing else; an area built ahead it flew into made one that
  can run). Past the edge of the world: gone, as before.
- **The Port city's kerb** (models/portCoast.js `CITY_RAMP`): the highway's last 10 m a voxel higher, level with the city's
  streets (the city's level kept: the railway's stations are laid by it); walked up a ramp of 12 shallow walk boxes before
  them (sim/walkBodies.js, `cityRampBoxes`, from the coast's own window: models/portCoast.js portLand), driven up as the
  slope it is (sim/cars.js smoothGround); the guard rails end before it.

**Measured** (headless Chrome, medium, the laptop loaded by two other agents: a normal frame 50–83 ms; the Port city's
harbour ↔ highway border walked three times, as FS):

| | before (FS, same walk, same day: `base0`) | after (`a2`) |
|---|---|---|
| the crossing's own work | 334, 206, 227 ms | 91, 81, 60 ms |
| of it: the view's setWorld | 305, 173, 207 ms (trees 119/10/71, sea 71/49/61, island group 64/55/43) | 64, 45, 48 ms (trees 14/2/9, sea 1/3/4, island group 10/8/8) |
| of it: the stand-ins | 24–30 ms | 12–34 ms (the list only) |
| the worst frame within 1.5 s | 600, 450, 316 ms | 217, 400, 367 ms |
| a normal frame (median) | 67–83 ms | 50–67 ms |
| JS heap over the walk | 971 → 1264 MB | 979 → 1339 MB |
| areas held / worlds built ahead | 187 MB / 385 MB | 187 MB / 385 MB |

The crossing's own work is down to a third; the worst frame round it is down on the first crossing (600 → 217) but still
2.5–7 × a frame on the next two: the frames after the crossing (a profile of them: the new area's first simulation steps on
the page's thread, the GPU's uploads and a program or two still compiled at once (the shadow pass's), the next area's
surface gathering) — not yet within twice a frame.

**Checked in the browser** (headless, medium): the harbour ↔ highway walk above; walked from the highway up the kerb's
ramp into the city (crossed); the Fantasy isle's village → frigate gap (3 m) walked across and back. The village →
island (2 m) and village → siege (6 m) gaps held: the areas beyond were not built ahead in the worker within 200 s, and
the edge holds until they are. A car over a border was not shown in the browser: the harbour's own car stops at the
terminal gate's barrier before the border, and the test driver's car (spawned without voxels, as the city's traffic)
took no throttle from it (it drives in node). Driving over a border is tested in node only (test/seamless.test.js: the
kerb's slope; FS's hand-over). portCity, fantasy, carrier, `?scenario=windowEntry` and `?scenario=dunes` load with no
page errors.

**Tests**: test/seamless.test.js (14: FS's 9; the area made ahead a step a frame and the area left kept; a coarse chunk made
coarse where it is meshed; the kerb walked and driven; what flies over carried on; a surface's chunks hashed a share a
frame), test/worldSurface.test.js (a test's surface hashed whole each frame), scenery, portCity, renderCore, viewKeep,
qualityTiers.

**Left**: the worst frame round a crossing within twice a frame (the new area's first simulation steps spread or run ahead, the shadow
programs compiled ahead); a neighbour city's residents and traffic (src/city/life.js) drawn; a neighbour's full surface gathered
in a worker (it is still gathered on the page's thread, sooner); a car carried in carries no voxels (drawn by its shaped body,
as FS); what flies from a neighbour back into the area you are in (its edges are open only while it is the one that runs).

## Phase FT — The missing MCP tools, and every script's steps and events through MCP

The user's request: implement the tools the MCP test drive (FR) found missing; and check that the MCP can create,
update and delete scripts and the steps in a script, and the events of a script.

**The missing tools** (src/editor/assistantAuthoring.js, in the one table of src/editor/assistantTools.js; previewed,
one undo step each; test/assistantScripts.test.js):
- *the face brushed*: `sculptFace`: the sculpt mode's brushes (push, pull, smooth, inflate, pinch, flatten, crease) at
  the face's spots (forehead, brows, eyes, nose bridge and tip, nostrils, cheeks, cheekbones, lips, mouth corners,
  chin, jaw, temples, ears) in the head's own frame (it is sculpted turned 0.42 rad: the ray re-aimed until it meets
  the spot), mirrored by the face's spots, and a face preset first; kept in his body's sculpt;
- *the groom painted spot by spot*: `groomBrush`: sim/groom.js GroomDoc's brushes (comb a way, grow, cut, fill, thin,
  clump, curl, straighten, paint a colour, pattern, reset, mask) at the scalp's spots (top, crown, front, hairline,
  back, nape, temples, sides, behind the ears), the brows, the beard's (moustache, chin, jaw, cheeks, neck) or a point
  of his head, in the groom's own space (no figure needed), mirrored;
- *a garment's pattern*: `getGarment` (its panels' points, edges with their length, bulge, pins and seams) and
  `editGarment` (the 👕 Cloth tab's edits as data: set its cloth, colours, print, ease, layer, or a library material;
  movePoint, setBulge, insertPoint, deletePoint; a dart: a wedge taken out of an edge, its legs sewn; sew, unpick, pin,
  live; placePanel, addPanel (a copy, mirrored), removePanel; reset; remove). The cloth is the garment's: no panel has a
  fabric of its own in the model;
- *a clip's poses keyed*: `getClip` and `keyClip` (a bone's rotation in degrees at a time, keys deleted and moved; an
  ease: hold keys either side, as the keys are Catmull-Rom with no ease of their own; the root's keys; events; the
  clip's length, loop, blends);
- *a base sculpt*: `setAgentSculpt` (any of ai/archetypes.js's thirteen sculpts: body, looks, clothes, which of them;
  the archetype) and `newAgent { sculpt }`;
- *groups*: `editGroup` (rename, kind, side, unit, members added, taken out, counted; formation; behaviour and its
  route) and `deleteGroup` (roles are the agents' own: no group field for them);
- *a dog or an animal on the Rig*: `showAgent` shows its stand-in (rig/groomPanel.js openCreatureGroom, now on the
  stage's API as `showCreature`), framed from its side;
- *the material library* (new, render/materialLibrary.js; localStorage `fireSim.materialLibrary`): `makeMaterial` (a
  look kind of render/materials.js, colour, roughness, metal, a procedural pattern of render/pbr.js at a scale, detail
  maps: dirt, wear, moss, relief), `deleteMaterial`, `assignMaterial` (an object's material parameter set to the
  option nearest it and its colour; a terrain's surface, or painted at points; a garment's cloth, colour and print);
  `listMaterials` lists it; `buildMaterial(def)` makes its three.js material.

**Every script, its steps and its events** (src/editor/assistantScripts.js). The scripts the engine has: a sequence's
film script of a place's movie (cinema/filmScript.js), the scene's own film (scene.film: the intro's, the office
raid's), the Story library's stories (story/story.js) and their conversations (story/dialogue.js). (Group behaviours
are fields, not scripts: editGroup; sim/acts.js's acts are code.) Through sixteen tools:
- `listScripts`, `getScript` (the data and its steps flat, each with the ref the other tools take),
  `listScriptEvents` (what it waits on, what it fires, and the words each takes);
- `createScript`, `updateScript`, `deleteScript`;
- `addScriptStep`, `updateScriptStep`, `deleteScriptStep`, `moveScriptStep`: beats, cues (re-sorted by time,
  moved to another beat), actions (their kinds checked); a story's nodes (linked after another on a condition); a
  conversation's lines and replies;
- `setScriptEvent`, `deleteScriptEvent`: a beat's end condition, a cue's trigger (a time or a condition), the marks a
  film sets on the world's events; a story's edges (from, to, when: an event matched, a place reached, a time, a flag,
  an item, a reply said, an object's or a group's state; and what they do: flags, counters, a message, an object
  spawned or removed, a scene loaded, nature…); a reply's condition and effects (flags, attitude, an item);
- `playScript` (a film's script from a beat on the place's world: the movie's cameras when it has clips, else its own
  player with the camera free; the scene's film from a beat, through the intro's player when the scene is a film; a
  story from a node, on the story runner; a conversation opened in its story, from a line), `getScriptState`,
  `fireEvent` (an event into the running world, carrying a place as the world's own do), `chooseReply`.
The film scripts are the scene's (one undo step as any scene edit); the stories the library's (an undo entry of their
own: assistantApi.js's library edits take a tool's arguments now, a story's or a film's).

**The check** (scripts/mcp-script-check.mjs): an MCP client over stdio, as scripts/mcp-showcase.mjs, that drives the
editor page (headless Chrome, windowEntry) through the bridge only; for each kind of script it creates, reads,
updates, reorders, deletes and plays the script, its steps and its events, and checks each through the read tools and
by playing it (a film's flags, captions and marks after a fired explosion; a story moved on by fired events to its
ending, its flags set; a conversation's hidden reply not offered, the other chosen; a beat and a story deleted, undone,
deleted). 60 checks, all passing:

| script | what | create | read | update | delete | reorder | run |
|---|---|---|---|---|---|---|---|
| film | script | ok | ok | ok | ok | — | ok |
| film | step | ok | ok | ok | ok | ok | — |
| film | event | ok | ok | ok | ok | — | — |
| sceneFilm | script | ok | ok | ok | ok | — | ok |
| sceneFilm | step | ok | ok | ok | ok | ok | — |
| sceneFilm | event | ok | ok | ok | ok | — | — |
| story | script | ok | ok | ok | ok | — | ok |
| story | step | ok | ok | ok | ok | ok | — |
| story | event | ok | ok | ok | ok | — | — |
| conversation | script | ok | ok | ok | ok | — | ok |
| conversation | step | ok | ok | ok | ok | ok | — |
| conversation | event | ok | ok | ok | ok | — | — |

With `--authoring` it drives the new authoring tools on the Rig (a dog shown, a face brushed, the groom painted, a
dart, a library material on a garment, a clip keyed, a base sculpt, a group edited and deleted) and saves their
screenshots.

**The bugs met, fixed**: the movie's script player (cinema/scriptPlayer.js) never set the film's marks on the world's
events (script.marks: only the intro's player did); a film's script could not be played from a beat
(`ScriptPlayer.jump`); an event fired by hand without a place broke the view's flash (fireEvent gives it one). The Rig's agent panel (rig/agentPanel.js) kept its old copy of the agent on a library reload, so its next autosave wrote an assistant's edit (a dart) back over; it now takes an agent changed elsewhere (test/rigAgents.test.js). A dart keeps its edge's pin on both parts. The authoring checks (--authoring: a dog on the Rig, a face brushed, the groom painted, a dart, a library material on a garment, a clip keyed, a base sculpt, a group edited and deleted): 8 of 8 passing in the browser.

The tool table: 62 → 90 tools (and the bridge's bridgeStatus).

## FV. three.js r169 → r187 on the WebGL path (`threeUpgrade`; AAA plan A1, decision D1)

**What**: three 0.169.0 → 0.187.0 (package.json, package-lock.json; the same dependency, no new one). The WebGL
renderer is kept (WebGPU/TSL is A15). Every migration note r170–r187 (the wiki's Migration Guide) checked against the code.

**Breaks found and fixed** (by the release that brought them):
- r182 (shadow maps are depth textures compared in hardware; point lights' maps are cube depth maps): render/media.js
  read the sun's map as packed RGBA (`unpackRGBAToDepth(texture2D(map.texture))`): the media pass's sun shadow now reads
  `shadow.map.depthTexture` as a `sampler2DShadow`. render/lightLoops.js (the point lights' loop kept a loop) writes
  the shadowed lights' `getPointShadow` under r187's own guard (`SHADOWMAP_TYPE_PCF || SHADOWMAP_TYPE_BASIC`).
- r184 (three caches the pixel storage state): render/pbr.js's upload of a baked layer set `UNPACK_*` with raw
  `gl.pixelStorei`, leaving three's cache wrong for the next texture upload: it goes through `renderer.state.pixelStorei`.
- r187 (PMREM made with cube render targets): the view's environment target is a `WebGLCubeRenderTarget`, whose
  `clear(renderer)` the renderer set (render/rendererSet.js) called with no renderer on a scene change, so no world was
  built (`Cannot read properties of undefined (reading 'getRenderTarget')`): a render target is not cleared there now.
- r187 (Lambert and Phong lit by `scene.environment`, as the standard materials are; r169 left them out): our Lambert
  materials (the grass, the shore's marram and wrack, small props) are lit by the hemisphere light that stands for the
  sky already, and with the sky's PMREM on top they were drawn near white (the dunes' driftwood and marram).
  render/lightLoops.js `installNoLambertIBL` keeps the environment's diffuse light for the standard materials only
  (also imported by render/stage.js, the Rig's and the editor's stage).
- Deprecations (each a console warning): `THREE.Clock` → `THREE.Timer` (r183: camp/stage.js, rig/stage.js, faces.html);
  `new SMAAPass(w, h)` → `new SMAAPass()` (r175); `iridescenceThicknessRange` → `iridescenceThicknessMinimum/Maximum`
  (r187: render/dragon.js); GLSL `inverseTransformDirection` → `transformDirectionByInverseViewMatrix` (r185:
  operator/shader.js, render/feathers.js, fishLook.js, furShade.js, stirrers.js).
- Not hit: every addon we import is still there (OrbitControls, TransformControls, GLTF/FBX/OBJ/MTL/PLY/STL loaders,
  EffectComposer and its passes, GTAO, SMAA, Reflector, ConvexGeometry, RoundedBox, BufferGeometryUtils); no WebGL1
  paths, no removed encodings, no Sky addon, no RGBELoader, no `copyTextureToTexture3D`, no Multiply/Subtractive
  blending, no `CubeUVReflectionMapping`/`ENVMAP_TYPE_CUBE_UV` in our shaders; `setViewport` only with no target bound.
- A measuring change, not a cost: `renderer.info.render.calls` now counts the shadow pass's draws too (r187 resets
  the counter before the shadow maps, r169 after them): the Rig's and the culling overlay's call counts read higher.
  The draws themselves are the same (windowEntry, counted one by one on both: 248 a frame outside the shadow pass).

**The shader patches**: test/shaderAnchors.test.js scans src/ for every fixed text a shader patch searches for (the
first argument of replace/replaceAll/indexOf/includes/split in the files that patch shaders, a literal or a const
naming one: 365 anchors in 60 files) and requires each to be found in the installed three's ShaderChunk/ShaderLib, or
to be one of our own texts (listed, or written by our code in the same file). Run against r169 and r187 side by side,
every anchor three had is found in the same chunks and programs on r187 (`distanceRGBA` is renamed `distance`, where
`#include <common>` is still found): none lost. It also checks the point lights' loop is replaced and Lambert's
environment light is off.

**Adopted from r170–r187 (WebGL)**, by the upgrade itself: soft PCF shadows (r182: hardware-compared depth, a 5-tap
Vogel disk turned per pixel, `shadow.radius` still its width), the better indirect specular of rough materials and the
cube PMREM (r181, r187), multi-scattering energy compensation for direct light, cube depth maps for point lights;
`Timer`. **On WebGL, not adopted** (not cheap, or another phase's): `LightProbeGridWebGL` (r186: an L2 SH probe grid
the core shaders read; its bake is a cube capture per probe: A4), `SunLight` (r187 addon: a sun with two shadow
cascades, read by WebGLLights; our sun, its fit and the patches that find the directional loop would move to it: A12),
`compileAsync` (render/asyncCompile.js does its own). **WebGPU/TSL only**: the SSR, TRAA, SSGI and screen-space
shadow nodes, clustered lights, the LightMapper (r187, imports `three/webgpu`), VXGI.

**Look and frame** (headless Chrome, the laptop's integrated GPU, 1280×720, medium unless said; the scene's own
starting camera, the sim stopped; frame = median ms of 150 frames; draws = draw calls a frame outside the shadow pass;
light = the mean luminance's change; the frame times swing ±30 % with the other agents' load, so the side-by-side runs
(r169 and r187 one after the other in the same browser, through a proxy serving the pre-upgrade src with r169) are the
ones to read for speed):

| shot | frame r169 → r187 | draws r169 → r187 | light |
|---|---|---|---|
| windowEntry | 27.3 → 27.1 | 249 → 249 | +1.8 % |
| dunes | 31.7 → 20.5 | 66 → 67 | +3.9 % (the waves' line) |
| armoury | 50.4 → 43.9 | 397 → 396 | −2.2 % |
| cenote | 43.9 → 35.3 | 96 → 96 | −1.3 % |
| oldWood | 35.0 → 34.8 | 92 → 91 | +6.3 % (a dark wood: +2 levels; the rain's streaks) |
| aviary | 33.0 → 26.3 | 92 → 92 | +2.8 % |
| rescueTeam | 61.3 → 44.1 | 165 → 168 | +1.4 % |
| portCity | 56.2 → 45.4 | 203 → 203 | +2.5 % |
| campNight (night, point-light shadows) | 101.8 → 99.9 | 1229 → 1228 | −0.7 % |
| the Rig (side by side; alone 11.0 → 6.6) | 12.9 → 15.8 | | +1.0 % |
| the editor, windowEntry (side by side) | 13.9 → 16.0 | 151 → 151 | |
| windowEntry, high (side by side) | 71.3 → 67.5 | 255 → 253 | +2.0 % |
| cenote, high (side by side) | 72.2 → 72.1 | 101 → 112 | +0.8 % |

No shift from a changed default is left: the one found (Lambert's environment light) is undone; what remains is
±2–4 % either way by scene (the better indirect specular of rough materials and the multi-scatter term, a little
brighter on rough ground in low sun) plus the sim's own changes between loads (waves, rain, mist, people). Shader
programs per scene are more (windowEntry high 60 → 85): r187's depth and distance programs and its lights' variants.

**Tests**: test/shaderAnchors.test.js (new, 3); every render/material/shader test file and as many more as time
allowed, one file at a time: 79 files, all passing but two failures that are the same on r169 (seaDrawn: 2 of 4, the
moored launch's drawn sea; village: 1 of 7, the dung prop's bounds).

**Browser** (headless Chrome, medium and high): windowEntry, dunes, armoury, cenote, oldWood, aviary, rescueTeam,
portCity, campNight, windowEntry and cenote on high, the Rig (`rig.html`) and the editor (`?scenario=windowEntry&mode=edit`)
load with no page errors and no shader compile errors (world built, `sceneReady()` ready). The D3D compiler's
"potentially uninitialized variable" warnings in our functions (pbrSampleD, pbrMain, crowdSwing, oDepth, wxRegion) are
as on r169; three's FXAA shader now adds one; r169's "Sample Bias" warning is gone.

**Left**: the D3D compiler's warnings above (our functions' early returns: a later tidy); the probe grid (A4) and the
two-cascade SunLight (A12) on WebGL; the extra shader programs' compile time at load.

**At merge**: package.json and package-lock.json changed (three 0.187.0, `--save-exact`): run `npm install` in the main
repo once.

## Phase FX — TODO split into three plans (`todoPlans`)

(Branch `todoPlans`, docs only; the user's decision of 2026-12-11.) docs/TODO.md (386 lines mixing open requests, long
struck-through entries for finished work, known problems and the long-term list) is split into three plans and a
one-page index:

- [the AAA plan](../AAA-plan.md) (the look) keeps its roadmap A0–A15 and decisions D1–D12 and gains
  [section 8](../AAA-plan.md#8-backlog-absorbed-from-the-todo), the look notes and look bugs as AAA-1 … AAA-24, each
  mapped to a roadmap step;
- [the engine plan](../engine-plan.md) (how it runs) is new: ENG-1 … ENG-25 (the "one engine" leftovers, performance and
  culling, seamless areas — the old item 52 and FU's left — the solvers, the renderer path, saves, stability, the
  tooling);
- [the features plan](../features-plan.md) (what you can do) is new: FEAT-1 … FEAT-53 (the open requests 39, 49, 51, 53,
  the MCP and editor gaps with FT's left, FW's library files as a placeholder, showcases, behaviour, the known bugs).

Each item: a stable ID with its old number in brackets, a status, a priority (P1–P3, first guesses for the user) and a
size (S/M/L). The struck-through entries were not copied: each named a phase that is here (checked by grep: every phase
the old list cites has its heading in this file). What finished entries still listed as left was carried into the
plans. [docs/TODO.md](../../TODO.md) is now the index (the plans, the naming, a "New requests (not yet sorted)" section);
the list before the split is in git at 9f1b188c. The links to it and to its numbered items across the docs, src and
test comments now point at the plan items or the PLAN3 phases; this file's older mentions of "docs/TODO.md item n" are
left as the record of where a phase came from.

## Phase FW — Library files: the Rig's agents, Groups, Objects and Story open, save, import and export as the scene does

The user's request: "The scene has import/export and examples, but Rig, Groups, Objects and Story still don't work in a
similar way." Before: the Scene had its File menu, the Open dialog with examples, project folders, a file dropped; the
Groups exported and imported JSON (no examples); the Objects exported 3D files and the model library's JSON; the Story
exported and imported one story (its two examples only seeded into an empty library); the Rig's agents had no file at
all.

**One file layer for the four** (src/editor/libraryFiles.js, no DOM: node and the export script use it): an item as
`<name>.agent.json` | `.group.json` | `.object.json` | `.story.json`, `{ format: 'fireSim.item', version: 1, kind, name,
description, <agents|groups|objects|stories>: [the item, or every item], deps }`. `deps` carries what it needs that is
not built in (depsOf): a group's agents (its dog), an agent's custom clips (any clip id of the clip library named in
him) with their disciplines, his archetype's clip adjustments and the 📦 objects he carries, a story's groups (named in
its conditions), its people (talk `with`) and objects (by id or name); an object carries its files (its .glb, photo, or
imported 3D files) base64 inside (the model library's own record: models/modelLibrary.js libraryToJson). Read and
validated (readItemFile: a newer version refused, a scene file sent to the scene, the wrong kind named); older files
migrated: the Groups' Export JSON (its members' agentDef taken out as deps), a bare story, the model library's file, the
Rig's library export (agents with their clips), a project's library.json, a bare agent. Import (clashesOf,
applyImport): a different item of a name taken is a clash, asked: keep both (the file's renamed; its groups and stories
that name it follow), replace (an object keeps its id), skip (yours kept; the default for what it carries); the same
item is no clash; clips merge by id; a group's or story's id taken gets a new one. Thumbnails drawn from the item as SVG
(an agent standing in his clothes' colour, a group's formation from above, a story's graph, an object's shape).

**The same File menu in each module** (src/editor/libraryFileMenu.js, at the top of each module's picker in the top bar,
editor.js): New …, Open… (Ctrl+O in the module), Export “X”… (Ctrl+S), Export all …, Import…. **The Open dialog** is the
scene's (src/editor/openDialog.js, now given a source: the scene's or a kind's) filtered to the kind: Examples (cards,
thumbnails, category chips, search), Yours (the library in this browser, each with ⤓ Export), On this computer (a file
imported). An example opened goes into its library and is selected in its module. A file of these kinds dropped on the
page, in any mode, goes into its library (editor/fileMenu.js openFiles: the Scene's own drop and its *Open a scene
file…* too: a dropped .agent.json goes to the agents). The modules' own buttons go through it (the Groups' Export file,
Export all, Import…; the Story's ⤓ Export, ⤒ Import; the Objects' Object file, Export all objects, Import…): no second
way left. The Rig's animation library export (clips and agents, the animation editor's) stays the clips' file; Import…
reads it.

**The examples per kind**, made from the code by `node scripts/scenes.mjs export` and compared by `check`
(src/editor/libraryExamples.js; public/examples/agents/, groups/, objects/, stories/: each a .<kind>.json, its .svg,
the kind's index.json, format fireSim.itemExamples): 25 agents (the 19 presets of ai/agents.js and the rescue team's
Lena, Tom, Ines, Ravi, Kaya the dog, Jonas), 15 groups (the 13 presets and the rescue team's Rescue team and Casualty,
their agents with them), 5 designed objects (src/objects/examples.js: a pine crate, a steel drum, a traffic cone, a
rubber ball, a clay pot cut by a boolean; their ids and dates fixed so the files do not change), 2 stories (the castle
gate and the riots, their generated ids made stable).

**The assistant's tools** (src/editor/assistantLibrary.js, in the one table): `listExamples { kind, query }`,
`exportItem { kind, name, all }` (read), `openExample { kind, id, onClash }`, `importItem { kind, json, onClash }`
(edits: previewed, applied as one undo step over every library they touch, the objects they bring taken out of the
store again on undo). The tool table: 90 → 94 tools.

**Tests**: test/libraryFiles.test.js (11: a round trip per kind with its deps, clashes, the older files, the wrong
kind, thumbnails, the examples the code's and each opening as its kind, the Story's seeded stories the same as their
examples), test/libraryFileMenu.test.js (6: each module's
File menu, the agents' Open dialog with its examples, chips and search, an example opened and selected, a group
exported and imported the same, a clash asked and kept both, an object's .glb into the store, a story into the Story, a
file dropped on the scene, the four assistant tools with preview, apply and undo).

**In the browser** (headless Chrome, the editor): windowEntry, dunes and the editor (`?scenario=windowEntry&mode=edit`)
loaded, sceneReady, no page errors; in each module its File menu, File › Open… with its examples (agents 25, groups 15,
objects 5, stories 2; every thumbnail loaded; the categories as chips), an example opened (Lena in the Rig, the Rescue
team with its five people and Kaya in Groups, the clay pot in Objects, the castle gate in the Story), exported and
imported again the same (no change). It found one fault, fixed: the Story seeded its two stories with ids generated at
each start, so its castle gate and the example's differed and opening the example made "The castle gate 2": the
examples are now made with stable ids (story/examples.js stableStory), the seeded copy and the file the same (a
library seeded before keeps its old ids: opening the example there asks).

Left:
- An object exported as a folder (its 3D files beside a small .object.json) rather than embedded base64: only embedded
  now (a large imported model makes a large file).
- A project folder's library.json is not split into per-item files; and the Open dialog's *Yours* tab shows the
  browser's library only (no folder of item files).
- The Rig's animation library export (clips + agents) is still its own file in the animation editor; a `.clips.json`
  kind of its own would fold it into this menu.
- A dropped 3D model file (.glb …) in 📦 Objects still goes through its Import/Export section, not the page's drop.
- A renamed object on import: the stories in the file that name it by its *name* are not renamed (by id they are).

## Phase FY — Panes hidden and folding; the story board's menus (`panes`)

(Branch `panes`; the user's requests of 2026-12-11: "Make sure the panes can also be hidden and reinstated, and allow
for folding of groups and hierarchical elements (scenes, objects, world, ..)"; "Story: instead of having the
connect, delete, .. in top, have it as menu on the drawing board and the elements on the board, and also by pressing
eg delete button on keyboard"; and, added during the phase: "check on the groups pane, that one is very slow and
movement in the area is different from the others. And the adding of new members should be by drag & drop".)
How each works: [editor-and-tools.md](../../engine/editor-and-tools.md#panes-hidden-and-reinstated-plan3-fy).

- **Panes hidden and reinstated, everywhere** (ui/panes.js, one module for all): every pane has a ✕ that folds it
  to a slim tab at its edge (the tab brings it back) — Edit world's outliner and properties, the Terrain's panel,
  the film pane, the movie's timeline (a tab at the bottom), the Rig's, Groups', Objects' docks, the Story's side
  panel, the Assistant (in every module). The view takes the room (the stages' docks' edges move, the subject is
  framed between the docks that are open). **▦ View** in the top bar lists the module's panes with a tick, **Hide
  all panes** and **Reset layout**; **Tab** hides them all and brings them back (not while typing, no modifier,
  not in Play; no editor key used Tab before). The layout is kept per module (localStorage, in try/catch). The
  Rig's layout rule became the rule of every module (`dockBoxes`, `MODULE_DOCKS`; `rigBoxes` is it with the
  Rig's overlay and sculpt cases); the old « Fold of the Rig's outliner is the ✕ now.
- **Folding in every list and hierarchy** (ui/tree.js): one tree for Edit world's outliner (🌍 World, then the
  ground, people, groups, lights, cameras, places, imported, then the objects by the palette's headings; three or
  more of a kind a branch of their own; what is inside an object under it), the Groups' members (by kind, ×n),
  the Story's storylines (conversations, nodes by kind); folding headings for the top bar's pickers (scenes and
  projects, agents, groups, objects), the + Add palette (the library by category), the Open dialog's examples (by
  category), the Rig's outliner, the Groups' palette; the properties' lil-gui folders kept open or closed per
  kind of object. Fold and unfold all (⊞ ⊟), Alt-click a branch with all below it, the selected item's branches
  open, ↑ ↓ → ← Home End in a focused tree, the folds kept.
- **The Story board's menus** (ui/contextMenu.js, the one context menu; story/boardOps.js the actions): the top
  bar keeps New story, Export, Import and ▶ Run; right-click the board (add a scene, moment, ending or talk there,
  paste, select all, fit, conversations, undo, redo), a node (connect from here, edit, duplicate, copy, set as
  start, ▶ play from here, delete), a choice (edit its condition and effects, reverse, delete); a node's ● handle
  dragged to another node makes a choice; Delete / Backspace, Ctrl+D, Ctrl+A, Ctrl+C / V, Esc, Ctrl+Z / Y (the
  story's undo is new: one step per action). Shift-click selects more than one.
- **The Groups**: *slow* — measured in headless Chrome (1366×768, 20 slider events each): the spacing slider cost
  349 ms an event for the starlings, 42 for the deer, 421 for the fire team, because each event built the preview
  world and its figures anew; now a change that keeps the members moves the figures (`relayout`), the layout
  waits for the next frame, the members' list redraws only when the members change: 11, 16 and 16 ms an event,
  a frame after one 40, 36 and 42 ms (was 366, 52, 444). Idle frames were and are 16.7 ms; nothing is drawn while
  the module is hidden (checked before and after). *The camera* — the Groups' own orbit (damped, its own limits)
  is now the Rig's and the Objects' (render/stageControls.js `stageOrbit`), framed between the docks.
  *Members by drag and drop* — a palette of the library's agents and the species (by kind, searched, icons) whose
  tiles are dragged onto the members' list or the stage (where it lands: the nearest place in the formation); a
  click adds one; dragged out of the list or Delete takes one out; ×n for a big herd; one undo step each. The
  group's data and the MCP's `editGroup` are unchanged.
- **MCP**: `setPanes { module, show, hide, hideAll, reset }`.

Tests: test/panes.test.js (the layout rule for every module's docks at three sizes, folded and not; a pane's ✕,
its tab, kept, Hide all and back, Reset, without storage; Tab and when it is left alone; the View menu; the tree's
folds, Alt, the selected path, fold all, the keys; folding headings; the context menu; the Story board's actions
and their undo; the Groups' members dropped, taken out, ×n, undone). The Rig's, the Groups' and the Objects' layout
tests pass as before (rigAgents, groups, objectsPanel), and topBar, projects, editorStages, story, assistant,
groupsStage. In the browser: a pane hidden to its tab and back in Edit world, the Rig and the Objects; the outliner
folded; the View menu and Tab; the Groups' timings and a member dragged onto the stage; the Story board's menus on
the board, a node and a choice, a node deleted by the Delete key (and Ctrl+Z), a choice dragged from a handle.

What's left: [FEAT-57](../features-plan.md) and [FEAT-58](../features-plan.md).

## Phase FZ — Objects: views, the join, previewed operations, editing, a material browser; textures and uv (`objectsTools`)

The user's requests on the 📦 Objects module (FEAT-56): "Allow switching to different views such as wireframe,..."; "The
add (join) functionality doesn't seem to work"; "Allow for seeing the impact of the operation before actually applying,
and rather have it's coordinates adapted by mouse placement and changing orientation too"; "you can start from a simple
shape or import, but then again you want to be able to modify it further and the panes don't allow it any more"; "The
materials is a simple, basic selector, but a user would want to see what he's applying"; and, added while it was under
way: "I also haven't found the import/export/applying of textures and multiple material layers and uv coordinates for
objects yet".

**The join** (src/objects/csg.js). Reproduced first, in node and in the browser (worker path): add, subtract and
intersect of boxes, spheres, cylinders, overlapping, touching face to face, half over (coplanar faces), one inside the
other, apart, a rod through a sphere, a torus with a rod. What was wrong: (1) the prefilter (only the faces near the
other's box enter the BSP) built an *empty* tree where one surface came nowhere near the other's box (a box inside a
sphere): an empty tree is all outside, so the inner box's walls were kept inside the sphere (add: volume 0.586 for
0.522; a small box minus a sphere round it: 0.027 left for 0). Now a ray from one of its points, its crossings counted
(`insideMesh`), decides inside or out, and the result is made at once. (2) The result was never watertight: the BSP
splits a face where the other cut it but not its neighbour along the same edge (T-junctions: 1 763 open edges on a
sphere joined to a sphere), and the vertices were welded by rounding (two points either side of a cell's edge stayed
apart): a crack the sculpt pulls open. Now the vertices are welded within the BSP's own tolerance (`weldNear`, a grid
looked at round each cell) and each open edge is split where a vertex lies on it (`closeSeams`; the rim's points a hair
apart snapped): boxes, cylinders, nested and touching shapes come out closed; a sphere's pole against another's leaves a
few sliver edges shared by three faces (under 0.5 %). (3) The Apply button kept saying "Apply: subtract" after Add was
picked (the panel was not drawn again), and the default tool (a 0.6 m sphere at 0.35, 0.35, 0.35) sits mostly inside a
1 m object, so an add showed a small bump: the preview below makes both plain. In the browser an add of the default
sphere on a box went from volume 1.000 to 1.047 and a subtract to 0.935 (the worker), as node's.

**View modes** (src/objects/stageTools.js): shaded, wireframe, shaded + wireframe, x-ray (see-through, its wireframe
over), flat colours per region (a distinct hue each), normals, clay (a matcap), uv checker; a menu over the stage and
**Z then 1–8** (1–3 stay the edit mode's: Z first); remembered (localStorage `fireSim.objects.view`). The materials of
the modes are unlit or Lambert ones (not the lit-material budget's).

**The boolean shown first** (Shape › *Show it first*, on by default): the tool drawn see-through (green add, red
subtract, yellow intersect, its wireframe over) where the mouse is on the object, its up turned to the surface's normal
(*Turned to the surface*), its middle snapped to a step (*Snap*); the result computed live in the worker (`booleanAsync`)
with a coarser tool (detail 0.25) 120 ms after it moves, in full (0.5, as applied) when it rests 650 ms, one at a time,
the latest winning, and drawn in the object's place. A click on the object or **Enter** applies it (the full result
already made is used: no wait), one step of the undo. **G / R / S** give the tool render's TransformControls (as Edit
world's gizmo), **X / Y / Z** one axis, Esc back to following, Esc again off. The tool has a turn (x, y, z in degrees,
three.js's XYZ order) as well as its middle and size; the fields follow the ghost.

**Edit mode** (Edit section; src/objects/meshEdit.js, the operations as plain data, node-tested): vertices, edges or
faces (1 / 2 / 3); a click picks (on the mesh as it is, not the drawn one split at sharp edges), Shift adds, a drag a box
(what faces the view, all in x-ray), Alt+click or a double click a loop (edges: the straightest way on, stopping at a
corner sharper than 40°) or the linked faces; A all, Alt+A none, L linked. The gizmo on what is picked (G / R / S, X /
Y / Z): moved live, applied on release as one step of the undo. **Extrude** (E: walls round the rim, the new faces picked
after), **Inset** (I, each face), **Bevel** (B: an inset whose middle is pushed out; a face's, not an edge's), **Loop
cut** (Ctrl+R: every face cut on the plane through what is picked, square to an axis), **Merge** (M), **Delete** (X),
**Fill holes** (F: each open rim fanned from its middle), **Mirror** (an axis; both halves kept or not); the whole
object moved, turned and scaled; its origin at its base, its middle or what is picked; seams marked for the unwrap.
Twins at one place (a uv seam's) move as one; uv, colours and regions are carried. **The panes after a start or an
import**: every section stopped at `need()` with "Its mesh is not in this browser." when a mesh could not be read, with
nothing to do there; now it says why (the error) and offers *Import its files again…* and *Start from a box*. An
imported model's mesh was already read to sculpt (loadDesign); it is now edited in Edit too (checked in the browser: a
textured .glb imported, 18 faces of its top extruded 0.3 m, its uv and maps kept, closed).

**Looks you can see** (Materials; src/objects/looks.js): a material browser of 46 built-in looks (render/materials.js
kinds and render/pbr.js patterns: oak planks, rusty iron, red brick, ashlar, linen, glass…), the material library's
(FT, "Your library") and one plain look per sim material, each a rendered ball (drawn once by the world's renderer, where
the patterns' textures are baked, into one small render target; else by the editor's stage), with a search and
headings. Hover: shown on the object (the ★ region, or the whole); a click gives it to the ★ region; dragged onto a
region's row or onto the object, to that region. A region keeps its look (`region.look`, `part.look` in its entry) apart
from its sim material (what burns, breaks, conducts); a look picks the sim material it goes with (`simForLook`), which can
be changed after. Drawn with the look in the stage (render/materials.js `matUnique`, untextured there: the patterns'
textures are baked on the world's renderer, a WebGL context of its own) and in the world with its pattern
(render/importedModels.js `withLooks`, render/statue.js's clone keeping it). The stage's `new
THREE.MeshStandardMaterial` per region is gone (one hand-made lit material fewer in src/).

**Textures** (Textures & UV; src/objects/texturePanel.js): the ★ region's slots, base colour, normal, roughness,
metalness, occlusion, emissive: each a thumbnail, *Load…* / *Replace…* an image (PNG, JPG, WebP), ✕; a tint, tiling and
offset. An imported glTF's normal, metallic-roughness (packed, as glTF has it), occlusion and emissive textures, an OBJ's
`norm` / `bump`, `map_Pr`, `map_Pm`, `map_Ke`, `map_ao`, an FBX's decoded maps come into their slots (textures.js
`regionSlotMaps`). Written into the `.glb` (each map embedded; `extras.regionMaps`, `extras.tex` to read them back), named
in the OBJ's `.mtl`, and so in the `.object.json` (its .glb inside). A texture given to an object without uv unwraps it
first (smart).

**UV** (src/objects/uv.js, written here: no library in node_modules, none small enough to vendor): *Unwrap* smart
(charts of faces turning less than 66° from each other and from their chart's first, parted at seams marked in Edit;
each laid flat along its mean normal and packed on shelves into 0..1), box, planar (along an axis, in metres: a tiling
texture repeats a metre), cylinder, sphere; the vertices split where the uv parts (twins at one place: booleans, the
sculpt, subdivision carry it as before). The uv editor: the islands over the ★ region's base colour (or a checker), a
click picks one, a drag moves it, the wheel scales it, ⟳ 90°, flip, fit; each change one step of the undo. The *UV
checker* view shows the stretch on the object.

**Tests**: test/objectsTools.test.js (10: the join's boxes overlapping, touching, coplanar, closed with their volumes;
one inside the other and apart; curved shapes against the whole tree; closeSeams; extrude, inset, bevel; loop cut, loop
select, linked; delete, fill, merge, move, mirror, origin; every unwrap closed and a box's six islands packed without
stretch, an island moved, uv through a boolean; the looks' catalog and search; every map slot, tint and tiling through
the .glb and the .mtl, a look through save and load); test/objectsPanel.test.js (the sections).

**In the browser** (headless Chrome, the editor's Objects): each view mode; the ghost (add and subtract) placed by the
mouse on a box's side and turned, its result live; the join applied (closed: no open edge); a box's top extruded; the
browser's 68 balls; Red brick on a box, then placed in the world with its bricks; a textured .glb imported (its base
colour and normal map in their slots), its top extruded; a cylinder unwrapped (smart: 7 islands) in the uv checker.

Left (FEAT-59, FEAT-60):
- **Material layers** (a region's look as a stack: base + paint, rust, dirt, moss, decal, each a mask painted or
  procedural, blend, opacity): not done.
- **The assistant's tools** for the Objects (setObjectView, editMesh, previewBoolean, importTexture, setMaterialLayers,
  unwrapUV): not done (the assistant's preview / apply / undo for an object's mesh is a target of its own to write).
- The patterns of a look are drawn in the world and on the browser's balls, not on the Objects' stage (another WebGL
  context: the PBR library's textures are baked on the world's); the stage shows the look's kind and colour.
- Edit: edge bevels, a loop cut slid by the mouse, knife, bridge, select by islands of normals; the box select picks a
  vertex behind the object in vertex mode; the edge loop stops at a sharp corner (no quad topology on triangles).
- The ghost's size scales evenly (S on one axis scales it all); a texture's tiling and offset are the region's, not each
  slot's; one uv set (a second only if cheap: not done); the metalness and roughness maps are packed into one glTF image
  only as given (a separate metalness and roughness map: the roughness one is written).
- A sphere's pole against another's leaves a few sliver edges shared by three faces after a join.
