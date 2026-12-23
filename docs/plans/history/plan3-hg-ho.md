# Plan 3, phases HG–HO (history)

*History: this is part of [Plan 3](../PLAN3.md), split by phase group; the index of all phases is in [the history](README.md).*
*Before: [Plan 3, phases HC–HI](plan3-hc-hi.md). *

## Phase HG — A reef painted with the terrain editor (`reefPaint`)

Branch `reefPaint` (FEAT-207). The reef was code (models/seaLife.js `reefCoast`); now it is drawn in Terrain mode where
there is water, brings its sea life, dresses its bed, and the sea's plants and the land's grass have levels of detail.

- **(a) The Reef brush and area** (models/reef.js `reefCell`; models/terrainLayer.js `applyReef`; the character `reef`
  in models/terrainCharacter.js; editor/terrainMode.js, terrainPanel.js): under water only (the cell's water, or the
  sea's level); on land nothing is painted and a warning says so (`reefMessage`, a notice). The bed is lowered to the
  reef's flat (Depth, 2.5 m by default), outcrops rise from it, a crest (Crest m) stands along the seaward edge where the
  ground falls deeper than the flat, the edge falls to the deep as it was; its zones painted: coral (crest, outcrops),
  `reefSand` (a new surface, last in SURFACES: white sand) on the flat, sea-grass meadows in patches, kelp on the slope.
- **(b) Its life**: each reef (the layer's `reefs`, saved in `params.layer`; or a Reef area) a sea-life spec of kind
  `reef` scaled by its area (models/reef.js `reefLife`: schools, groupers, octopuses, jellies, crabs, rays, a shark on
  one over 1200 m²), with `near` 70 m: sim/seaLife.js lays it out only when the eye (the player or the camera, `w.eye`)
  is within it of its box and takes it away past 1.5 × (`spawnNear`, about once a second; `M.laid` tells
  render/seaLife.js to rebuild).
- **(c) The Reef scene** is a terrain (`reefTerrain`: land, a beach, a Reef area in the shallows, deep water), its open
  sea's dolphins and whale as before; `reefCoast` deleted (models/seaLife.js, models/index.js). The tests that used it
  (dolphins, fishSchools, seaLife) use `reefTerrain` (`reef: false`, or `life: 0`).
- **(d) The assistant**: `placeReef` (x, z or none: the shallows off the nearest beach, models/reef.js `reefSpot`; radius,
  length, depth, crest, life); paintTerrain's reef brush refuses on land with the same words.
- **(e) The mixed bed** (render/underseaDressing.js, render/seabed): on the sea grass eelgrass and turtle grass mixed
  patch by patch, kelp on the slope, sea whips among the coral; on a reef's bed (`world.seaSpawns` with `bed`), by its
  zones (the bed's material: coral the crest, white sand the flat, sea grass the meadow, kelp and rock the slope):
  cowries, conches, clams, scallops, urchins' tests, coral rubble, sponges and stones, one small file a kind and one
  instanced mesh a kind (the scale, turn and colour per instance; no copies). The Objects library has them as
  `nature/sea/sea-bed` (folder nature/sea, "Sea bed"). Sim materials: the shells, tests and rubble calcium carbonate,
  the sim's limestone `stone` (its `coral` is the living reef's rock); the sponge `foam`; the sea grass `seagrass`.
  The blades lean downstream in the current (`world.sea.current` plus a river's or a whirlpool's at the eye, eased:
  uniform `uCur`), flutter, and swing with the surge of the sea's biggest wave (render/ocean.js SEA_WAVES: `uSurge`,
  its orbit at the bed a / sinh(k·depth)), each by its stiffness (kelp and eelgrass limp, turtle grass less, a sea whip
  stiff); the offset reckoned in the world and turned into the blade's frame (inverse(mat3(instanceMatrix))).
- **(f) Levels of detail** (render/coverLod.js; render/quality.js `grassLod`, `seabed` by tier): the land's grass in
  full within near m, midFrac of the tufts a seven-blade tuft (one mesh for every kind, tinted and sized per instance)
  to mid m, farFrac a crossed card to far m (medium 20 / 40 / 75 m, 0.4 / 0.1; it was every tuft in full to 40 m and
  nothing after); the flowers fewer past the near band; the sea's blades as ribbons of 6, 2 and 1 rows the same way
  (medium 18 / 36 / 70 m); the coral heads, instanced by shape (a mound, a branching clump), in full within coralNear,
  coralFrac of them simpler to coralFar, none past it (medium 16 / 50 m, 0.5); the bed's things within `bed` (medium
  24 m). All refilled in 8 m cells when the eye moves ~2 m (1.5 m the grass); view.js setQuality sets the tiers.
- Tests: test/reefPaint.test.js (the brush refuses on land, a sea stroke, the population, the reef terrain, spawned near
  the eye), test/coverLod.test.js (the tiers, the grass's bands and counts, the reef's bed by zones, the current and
  the surge followed by the uniforms), test/undersea.test.js, test/assistant.test.js (placeReef).
- Browser (medium, 1280×720, base = the code before HG, the two run back to back; GPU ms median, triangles median a
  frame; "plants": the sea's plants hidden, what the rest costs):

  | view | GPU before → after | of it the plants | triangles before → after | draw calls |
  |---|---|---|---|---|
  | reef, above | 45.9 → 38.2 | 4.0 → 1.3 | 748k → 1.00M | 224 → 163 |
  | reef, below | 24.5 → 26.5 | 1.8 → 0.6 | 858k → 998k | 126 → 98 |
  | reef, near the bed | 21.2 → 22.6 | — | 768k → 834k | 216 → 84 |
  | waterWorks meadow | 29.3 → 31.2 | grass 1349 → 859 instances, 524k → 208k triangles | 2.43M → 2.11M | 305 → 278 |

  The sea's plants cost a third of what they did; what is left of below's +2 ms is the painted reef's own ground (its
  outcrops and crest: 22.7 → 26.0 ms with the plants hidden, 629k → 652k triangles). Loads: reef 20.5 → 13.9 s,
  waterWorks 28.7 → 16.8 s back to back (the 24.4 → 31.7 s seen earlier was the machine's load: a single run each,
  minutes apart, with other agents' sessions). Shots: ropes-work/shots/hg-hg-base3-* and hg-hg-after3-*.
- **(g) The look** (after the first shots): sea grass in tufts from one base (render/reefMeshes.js `tuft`: 10 blades of
  4 rows near, 5 of 2, 3 of 1 far; 5–12 mm wide, 20–60 cm tall, curved and leaning, tapered to a point, green / olive /
  brown with paler tips, a little of its own colour let through); the coral by shape (`coralGeometries`, each full and
  simpler: brain corals, a welded dome with meandering ridges and grooves in the shader, faded out where finer than a
  pixel; staghorns; table corals; sea fans across the current), sunk into the rock; the reef's sea life draws its coral
  and sea grass with the same shapes (render/seaLife.js; its old icosahedron brains and half-disc fans gone). Shells at
  their sizes (cowries 2–8 cm, conches 10–30 cm), half sunk, spotted, banded, ribbed (`mottle`). The ground: coral,
  sea grass, kelp and seaweed laid on the smooth height field (render/pbr.js: coral as gravel, the plants' beds as wet
  sand; as rock and as algae they stood as voxel pillars and dark facets); the outcrops rounded mounds up to 1.1 m, a
  few metres across, their sides under ~40° (models/reef.js); the zones' borders dithered so the surfaces blend.
  The dark triangles were the ground's own faces folded over where the height field pulled a steep outcrop's top
  under its sides (raycast: worldSurface faces facing down, on coral); with the gentler mounds a few thin ones are left
  at the reef's edge, where the brush's falloff steps the crest down to the beach (render/mesher.js ground field: not
  changed here). Medium, 1280×720 (one run; the machine was loaded, so the GPU ms is noisy: the plants' share is the
  difference with them hidden):

  | view | GPU ms (plants hidden) | triangles (plants hidden) | the sea's dressing |
  |---|---|---|---|
  | reef, above | 43.9 (47.3) | 847k (579k) | 232k |
  | reef, below | 29.3 (28.2) | 1.09M (685k) | 367k |
  | reef, near the bed | 25.8 (25.1) | 872k (483k) | 383k |

  Triangles under after3's above (1.00M) and look3's below (1.21M); the plants cost about 1 ms. Shots:
  ropes-work/shots/hg-hg-look5-reef-* (above, below, bedNear, coralClose, tuftClose).
- **(h) The dark slivers' cause** (after the merge): the sea plants and coral heads were voxels standing on the bed
  (models/terrain.js): kelp stipes up to near the surface on 12 % of its columns, sea grass and seaweed 0.25–0.5 m,
  coral heads 1–3 voxels on a third of the coral, all laid with gaps (fill 0.55–0.85), so parts floated. The ground's
  height field (render/mesher.js) flattened them, which hid the pillars but folded faces over at their edges. A pass
  in the mesher that took the field's move back where a face turned only brought the pillars back as spikes
  (reverted). Now the plants are a whole cover one voxel thick (kelp still here and there) and the coral heads are
  not voxels at all: the drawn ones (render/underseaDressing.js) stand on the cover, sea grass and seaweed on about
  half their columns as before. No sim read the taller voxels (the plants do not burn; the water fills round them).
  The Reef world meshed in node, its ground's faces (ropes-work scratch reefFold.mjs): 214k → 194k triangles, faces
  turned against their normals 7384 → 2670, facing down under normals up 3099 → 901. Shots: hg-hg-cover1-reef-bedNear
  and -wall (no slivers, no pillars), hg-hg-cover1-campIsland-default (as before).

## Phase HJ — The failing tests and the late first draws (`fixFailing`)

The tests that failed on plan-humans-world at c6d342b2, each first seen failing on the untouched tree, its cause
found, then the code or the out-of-date test fixed (no test loosened to pass); and the shader programs first drawn
after a scene had said it was ready (the ships agent's probe, ropes-work/ready-probe.mjs: `readyNow` dropping back).

**The tests out of date** (the test follows the code's change, with the phase that made it):
waterLook (GF kept the trees and the cars' bodies with the surface and props: keptPlaces' chain); help (76 cards:
GT's wine in the face); frigateCrew (GU, FEAT-198: the soldier's sunglasses, the lenses' id 7, out of his sculpt, a
library object he wears); rigOverlay (FEAT-174: Hit it for the dog and the animal too); inspectThings (GZ: the wind
turbine drawn from its file: awaited); worldEditor and assistantObjects (the tool groups below).

**The code wrong:**
- *cityLife, fleeing a fire*: not the schedule. When the city's dangers moved to a cursor (8424ee14) its start at the
  city's making (`evSeen`) was dropped: the cursor began on the first step, so an ignition pushed between the making
  and that step was never seen. world/life/life.js starts it at the making again.
- *objectMotion (FEAT-165)*: applyMotionRules kept the motion map normalizeEntry stores (its implied model and listed
  parts frozen: green leaves stayed `rigid`, a forced role overwritten). The map takes the parts just mapped and
  implies its model again unless one was chosen; paintedWeights returns the fit itself when nothing is painted.
- *village*: the dung heap's lump was a whole ellipsoid centred on the ground (its lower half 0.55 m under it, its
  bounds off its voxels'): the buried half pressed flat just under the ground.
- *sculptedArchetypes*: the ninja's groom was the kung-fu fighter's exactly: a close crop of his own.
- *speechLines*: a calm voice's speech volume sat at the speech engine's ceiling (1), so an angry or urgent line could
  not be louder: lines are spoken at 0.8 of it (`SPEECH_VOLUME`), louder ones up to 1; the line's voice text in
  lower case through.
- *spellHall*: the spell book's nodes (bookPull, forcePush, shield) had no hall rule and the hall nothing loose to
  pull in: three loose crates in the hall (the scene file exported), the three rules, the hall's reset puts the crates
  back and takes the shield off.
- *assistantMcpLoad*: the groups had grown past a small model's window. Split: **lights** (addLight, editLight,
  keyLight) out of scene, the default group (3123 → 1380 tokens; keyCamera to movie); **clothes** (dressAgent,
  wearGarment, kitItem, getGarment, editGarment) out of body and agents; **objectParts** (pieces, textures, physics)
  out of objects (look + objects 6537 → 3498, a small window again). Their words; ceilings for vfx, speech and the
  new groups; world (+ the rivers), animation (+ clip CRUD and the rig's events and detail), movie (+ keyCamera) and
  the whole set (38500) raised, each with the tools that grew it named in the test.
- *the cost tests* (seaLife, fishSchools, hail, waveSpray): test/costBudget.js times the work as the best of a few
  rounds and scales each budget by how much slower a fixed reference workload, timed in the same run, is than on the
  idle laptop (never below 1: an idle machine's budget is the test's own).

**Left failing, with the reason:**
- *kitFollow, slide*: the following pack's p90 has stayed 1.2–1.5 cm; what moved is the rigid baseline in that clip
  (0.8 → 0.0–0.2 cm, 69b8eba7), and the rule "following ≤ rigid + 1 cm" fails by 0.1 cm. A rigid fit to a bending
  back is a compromise: a contact-weighted fit (each point by its nearness to the trunk at rest) brought slide to
  1.1 cm but made the bike, the mantle and climbJump 0.5–1 cm worse; no weighting (KIT_FAR 0.15–0.6, KIT_CONTACT
  0.04–0.1) left every pose no worse, so it was reverted and the case left failing.
- *introMovie, the jump back to the kraken*: since ENG-133 (53822dda, sails torn from their cloth, flogging open in a
  gale) the frigate in the wreck beat ends 46 m to leeward of the reef and never grounds. The ships' code or the
  intro's wreck.enter: the ships agent's.
- *editorStages*: src/rig/vfxPanel.js makes a WebGLRenderer of its own; to draw through render/stage.js (the rig agent's).

**The late first draws.** Two causes in the engine, and one gap:
- render/culling.js `skipEmpty` hid every never-culled thing with nothing in it, so what fileWait.js `drawnFirstFrame`
  and `waitingForFile` leave unculled to be drawn empty once (the torpedo track, the subs' bubbles and spray, the wave
  spray, meshes waiting for their file) was never drawn empty, and its program compiled at its first real use. Those
  are left in now (`userData.firstFrame`, `waitsFile`).
- render/asyncCompile.js counted any material not seen before as new: a new material whose program three already had
  (a drawing's new instance, a clone) held `idle(1500)`, so the scene's readiness, for 1.5 s. Only a program that had
  to be waited on is new now (its start), and one in flight whose programs are ready does not hold idle.
- What is in the scene and shown but out of the view (culled by its bounds: the frigate's far side, the bark, the
  ground's marks and the sand's decals before any is made, the insects' points, the world surface's far chunks) is
  queued about twice a second as if drawn, into the target the scene was last drawn into (asyncCompile `warm`,
  view.js `warmPrograms`): compiled with the scene's, not when it comes into view. What is hidden (visible false: a
  level of detail not shown yet) is not looked at.
  The walk stops once settled (a walk that found nothing new, nothing queued or compiling: every program it has seen
  in), and walks again only when the draw hook meets a material it has not seen (what came in brings its unseen sides
  with it) or the scene is another one.

**The probe** (ropes-work/ready-probe.mjs, medium quality; the dips are `readyNow` dropping back after the first
ready, in seconds from the page's start; `ready` itself never dropped in any). The runs were on a loaded laptop, so
the first-ready times move with the load:

| Scene | Before: first ready | Before: dips | After: first ready | After: dips |
|---|---|---|---|---|
| frigate | 11.45 s | 13.04, 18.84 | 19.98 s | 21.51, 34.8 (none in the diagnostic run after the merge) |
| submarine | 24.26 s | 36.74 (the torpedo track) | 28.77 s | none |
| campIsland | 24.63 s | 25.81, 30.81, 34.72 | 34.45 s | 36.24, 39.62 |
| city | 28.8 s | 29.03 | 40.45 s | 43.12 |
| windowEntry | 17.9 s | 18.5, 21.4, 26.73, 29.57, 34.81, 42.78 | 156.47 s | none |

**warm's cost** (ropes-work/hj-warm.mjs, the walk timed in the page 15 s after ready):

| Scene | Shown objects | One full walk (every call, before) | A call once settled (after) | Walks in 20 s from 5 s after ready (after; before: every call walked) |
|---|---|---|---|---|
| city | 1368 | 1.2-1.9 ms | under 0.001 ms | 0 of 35 calls |
| frigate | 1404-1741 | 1.16-1.36 ms | under 0.001 ms | 1 of 30 calls (3.7 ms in all) |

**What is left of the dips** (ropes-work/hj-dip.mjs, after the merge of plan-humans-world: sceneReady's parts and
asyncCompile's state at each dip). The frigate had none in that run. Those left are things made after the scene said
ready, not ones that were in it and drawn late: campIsland has 604 shown meshes at its first ready and 804 five
seconds later (the camp's own made then, 19-34 programs compiling); city gets one new object just after ready, and its
one program is waited on, then idle's 1.5 s settle. The figures, the surface and the files were in at every dip.
Holding the first ready until such late-made things are in is the scenes' business (what they make after loading),
not the compile queue's.

**Second pass (plan-humans-world at f0aabe43).** Each failing on the untouched tree, its cause found:
- *bodyDesignRig, drone-fpv* (code): render/fileModels.js, objects/fileObjects.js and models/buildingFile.js took
  node for a browser whenever a `window` existed (test/fakeDom.js makes one), so they fetched a relative URL node
  cannot parse. Node is known by `process.getBuiltinModule` now, as figureFile.js and rigFiles.js already did.
- *temple, the grenade's side wall* (code, then the test): failing since the destruction merge (5a1810fe, bisected).
  sim/collapse.js gives laid stone a span of 0.6 m, so at the first look after any grenade the temple's whole ashlar
  roof slab (carried on columns 2.2 m apart) "hung over a gap" and came down, ~8500 voxels, its rubble filling the
  hall. A structure now stands as built in its spans as it did in its rows: the first time a voxel of a structure is
  cleared once the world runs (world.clearVoxel's `beforeClear`, set at the first step: watchBuilt), its whole box is
  surveyed before that voxel goes (surveyBuilt, the span pass shared as spanCost); a voxel hanging as built keeps its
  way down then over its reach (T.built), and comes down only when its way down grows past that (once per
  structure, 4-21 ms on portCity, officeMovie, dragonSiege). The roof stands; what over the breach carried on the
  lost stone comes down, into the breach and either side of it. The test was then out of date in two places: its
  "a way through" was one straight line from 0.6 m outside to 0.6 m inside, which the rubble either side blocked: it
  is a flood fill of the air through the wall's own thickness now (and the side wall is checked shut first); its
  column top counted any stone there, and the roof's pieces over the column, falling together, land on each other
  in a stack up to what is left of the roof: it counts the column's own stone (not F_BROKEN, landed rubble).
- *objectsImport, its uv kept* (code): since GX (2c0a2ece) models/meshTools.js parseModel hands three's loader a
  .glb without its images in node (no decoder), and GLTF_INFO kept that stripped json, so regionMaps found no
  base colour texture, no map, and loadDesign dropped the uv. GLTF_INFO keeps the file's own json now.
- *scenes, every model builds voxels: light* (the test): models/light.js (2026-12-15) is a light placed in a scene,
  no voxels by design (world.lights): checked as that, as the zones and the jets are.
- *introMovie, the costs per beat* (the test): a beat's cost was the mean of its steps against a fixed 40 ms; 9-14
  ms idle, but on the loaded laptop with little memory free one run had the pirates' beat at 119 ms (a few steps
  paged out). runFilm (cinema/filmStage.js) keeps each step's time (`each`); the test takes the mean of a beat's
  steps but its slowest tenth, against 40 ms scaled by the machine's slowness (test/costBudget.js) measured before
  and after the film, the slower taken. Idle the budget is 40 ms still: a beat dearer all through still fails.
- *heliTreeFall* (the scene, the test; one part left): it never passed, from the commit that added it (9f60035c).
  The scene gave the helicopter's start as the world's (10, 30), but a model's from is from its own place (30, 30):
  it began at the world's edge, z 60, and came down there in its first second; fromX -20, fromZ 0 now (the file
  exported), and it comes in and hovers over the oak. The test read the helicopter's AI before the first step that
  makes it (and its crew), and its rotor radius from the AI (HELI.rotorR). Two of three pass now. **Left failing**:
  the rocket story's "a branch snapped on his way down" (and so "its broken wood lets go"): the man flung from the
  door falls 1.2 m from the nearest limb at his closest (a sparse procedural oak; a body reaches 0.65 m), so no
  branch is met; and "its blades are broken off": with the copilot still at the controls he rolls off the throttle
  under 15 m (ai/helicopter.js stepFailure, its tail branch), the spin dies, it lands 'hard' at 5 m/s, and crash() sheds the blades only
  in a real crash, a spin or bent skids. Both are the story's choices (where he falls, what a hard landing breaks),
  for the helicopter's owner to settle.
- *kitFollow, slide* (**left failing**, as in the first pass): following p90 1.3 cm against rigid's 0.2 (the rule:
  no more than 1 cm worse), its worst better (1.6 against 2.5). Measured now: the slide's back is bent 0.49 rad
  all through (not under KIT_STILL), and the pack's fitted samples sit 4.1 cm RMS off their skinned places while
  the skin under it moves with the chest: the fit is over the whole pack, its outer points skinned by the
  torso's weights at their height swing on the hips' and spine's lever, so the fit trades 0.7 cm at the contact
  for them. Fitting the contact side only is what the first pass tried (worse elsewhere).
- *animals, flaky* (the test): the file never seeded, and the simulation's stream (sim/rng.js) is seeded from
  Math.random at load, so each run was another run. Over seeds the crow's test failed 1 in 12 runs (60 s in which
  it only hopped, pecked and preened: its day is a run of chance choices) and the mouse's at another seed (40 s
  with 3 steps of scurrying, no stop). meadow() seeds each scene (seed 11; TEST_SEED tries others), and those two
  watch until they have seen what they look for (the crow 3 min at most, the mouse 2): passes at seeds 3, 7, 9,
  11, 21, 42, 64, 100; the crow alone over seeds 1-30.

## Phase HK — The reef's draw cost after HJ (`drawCost`)

The coordinator's hg-cost run (reef, medium, 1280×720) showed the views dearer at 0a7d1c00 than at 5f8c6626, the
HJ merge between them (above 94 → 115 draws, 39.5 → 55.1 ms; below 79 → 102). **HJ was not the cause: that step was
how the run was measured.** On medium the sun's shadow map (`shadowEvery` 2) and the water's mirror (`mirrorEvery` 2)
are drawn every other frame, so a frame's draws are in two modes (reef above: 78-80 or 115-118). hg-cost reports the
*median* frame, and with about half the frames in each mode the median falls in either one from run to run.
ropes-work/hk-cost2.mjs also gives the mean and the quartiles. On the means, 5f8c6626, 0a7d1c00, and 3141d739 with
HJ's src change (a9869b50) reverted are the same:

| tree | above draws / ktris | below | bedNear | city |
|---|---|---|---|---|
| 5f8c6626 (two runs) | 98 / 786, 99 / 830 | 86 / 976, 86 / 973 | 81 / 831, 81 / 880 | 653 / 3979 |
| 0a7d1c00 (two runs) | 100 / 791, 100 / 925 | 89 / 980, 85 / 1050 | 82 / 875, 77 / 822 | 647 / 3936, 658 / 4020 |
| 3141d739 | 150 / 911, 151 / 907 | 141 / 1132, 146 / 1134 | 111 / 1016, 113 / 1010 | 685 / 3446, 653 / 3979 |
| 3141d739, HJ reverted | 151 / 938, 152 / 917 | 137 / 1131, 147 / 1115 | 113 / 980, 108 / 971 | 653 / 3979, 659 / 4026 |

The draws did go up later, at HG's merge (3141d739), by 35-55 a frame in all three reef views and not in the city.
A list of every draw by object over 2 s, 0a7d1c00 against 3141d739, put the new draws in seaLife: an octopus. HG's
seabed (a one-voxel cover, no coral-head voxels) moves where the sea life settles, and now an octopus is within its
50 m and in view. An octopus was 52 meshes: a mantle, a head, two eyes, and 6 segments on each of 8 arms, each
segment a mesh of its own. The added triangles (+100-150k) are the fish schools and the seabed's mesh in their new
places. They are not a draw-cost bug.

**The fix (render/seaLife.js octopusFigure):** the arms' segments are drawn instanced. Each segment place along the
arm (its own taper) is one InstancedMesh, and the 8 arms are its instances. The joints are still groups, posed as
before but kept out of the scene, and poseOctopus copies each segment's matrix down its arm into the instance. Culling
uses a 1 m sphere round the octopus (culling.js cullFollow). An octopus is now 10 draws, not 52. In close shots
(ropes-work/hk-octo.mjs) it looks as before. HJ is untouched: asyncCompile 11/11.

Means of every frame over 4 s, HEAD (3141d739) against the fix, run back to back, two pairs (draws / ktris / GPU ms):

| view | 3141d739 | fix |
|---|---|---|
| reef above | 152 / 915 / 46.4, 151 / 926 / 46.3 | 110 / 933 / 47.4, 108 / 918 / 33.2 |
| reef below | 137 / 1128 / 32.5, 141 / 1140 / 31.9 | 106 / 1134 / 29.7, 100 / 1137 / 25.5 |
| reef bedNear | 108 / 1004 / 30.7, 112 / 1039 / 28.2 | 89 / 1010 / 28.0, 92 / 1021 / 22.1 |
| city | 647 / 3936 / 80.8, 658 / 4014 / 57.8 | 649 / 3943 / 73.3, 654 / 3980 / 63.8 |

GPU ms swings 20-40 % between runs on the shared machine; the draw counts are steady. When comparing on medium, use
the means (hk-cost2.mjs), not hg-cost's medians.

## Phase HL — The editor's views draw the textured looks; the Objects' look picker (`editorLooks`)

The editor's views draw through one stage (render/stage.js, its own WebGL context). The textured library's looks
(render/pbr.js `material()`) read the world renderer's baked layers, which that context cannot read. HH fixed the
Rig's Layout only, by passing its copies (`objectModel(id, { pbrContext })`). Every other view drew them black or
in their mean colour. Before this phase, at 7509b11d, the stage's pictures showed the train car black, the tiled
shed's walls black under a flat red roof, and the frigate's hull black.

**The fix (render/pbr.js `pbrDrawsWith`):** the stage registers its renderer with one context of copies,
`pbrStageContext()`. objects/layerTextures.js `stagePatterns` now returns that same context. When a library material
compiles for that renderer (three calls `onBeforeCompile(shader, renderer)` once per renderer), it takes the
context's textures and tables. Its layer is added to the wanted list, and the copies are read back from the world's
renderer (`pbrContextFill`, one read at a time, then again for layers asked for meanwhile). A material given a
context of its own keeps it, and the world's renderer is not affected. A stage picture (`thumb`) whose layer was
first asked for while it was drawn waits for the read and is drawn again. This covers every view on the stage
whoever made the material: objectModel, a vehicle's mesh, `mat()` kinds with a layer (steel, wood, brick, tiles),
and an imported model's looks. No renderer was added: the page has 2 WebGL contexts (the world's, the stage's)
in Objects mode, in the Rig and with the pictures, before and after.

Views checked with shots: 📦 Objects, the Rig's Layout (the train textured, as HH made it), and the stage's pictures
(the train, the tiled shed's roof and the frigate textured, where at 7509b11d they were black). The other views draw
through the same stage, so the same hook covers them; they were not shot: the Rig's figure and vehicles, the model
library's pictures and its import preview (editor/modelLibraryUi.js), the 👥 Groups preview, the camp, and the VFX
panel (a stage view since 895ca479). The multi-frame overlay (rig/multiFrame.js) draws flat polygons on a 2D
canvas, so it has nothing to texture. The Rig workbench has no picker of library objects.

**The Objects' look picker (objects/objectLooks.js):** an object with `entry.looks` (the frigate's flags) or a figure
with variants (`FIGURE_VARIANTS`: the shepherd's breeds, the cat's species, the gorilla's and chimpanzee's builds;
render/importedModels.js takes its variant picks from it) gets a **Look** / **Variant** select in the left dock. A
look puts its parts' maps from the look's files over those regions. A variant is drawn from its figure
(loadImportedModel `<id>#<variant>`, as the world draws it) in the mesh's place and framed. Place writes
`lookedId(E, look)`, `<id>#<look>`. A rigged creature in another look is placed as an imported object, so the look
is kept. The assistant's `placeObject` takes `look` (or `object: '<id>#<look>'`), and an unknown look gives an error
that lists the object's looks. assistantMcpLoad stays under every ceiling.

**Found on the way:** objects/library.js `loadDesign` took the first PNG among an object's files as its photo,
drawn over every region. For the frigate that was a flag (`flag-spain-ensign.png`), so the whole ship was red in
📦 Objects. A look's maps are no longer taken as the photo. And models/meshTools.js `placedModel` cloned every material, and
three's clone drops a material's shader patches: a variant's dog was drawn plain white (its fur shader gone), and
a library look's material would lose its pattern. A patched material is now kept as it is.
After these changes `codeObjects --check` found the frigate's two LOD files changed, so `node scripts/codeObjects.mjs` made
them again: lod1.glb +500 B and lod2.glb -400 B, with the same 25 parts and materials and the same two flag images.

test/editorLooks.test.js: the looks and ids; `pbrDrawsWith` (a world-made material compiled by the stage's renderer
takes the stage's copies and asks for its layer; the world's and a material's own context are untouched); the
Objects' and the assistant's placing in a look. ropes-work/hl-looks.mjs and hl-before.mjs take the shots.

## Phase HM — Creatures posed through their rigs, not code (`creatureRigs`)

FEAT-208, decided by the user 2026-12-18. Every creature was posed by code each frame from the simulation's state;
only humans played clips. Here, one creature at a time, the pose goes through a rig: a skeleton, clips locked to the
simulation's phase, IK, chains and forces on top.

**1. Phase-locked clips, and clips over the built-in move** (rig/beastClips.js `playClip`, `clipOf`, `syncOf`). A
beast's clip by keys (the Rig's 🦴 Keys) replaced its built-in pose and was sampled at the world's time, so a gait
baked at one speed slid at any other. Now a clip has `sync` (`phase`: sampled at the stride's phase `F.phase` ×
its length, the built-in move advancing the phase by the distance covered; `time`: the world's time; unset: by
phase for a looped gait, by time for an act), `blend` (`replace`, the default; `layer`: each bone turned toward the
keys by the weight; `add`: the keys' change from the first key on top, × the weight) and `weight` (0..1). They are
kept only when not the default, so the clips saved before read as before. A moving creature (act `move`) plays the
clip saved under its gait's id (`F.gait`, set by render/animals.js `poseAnimal` and render/dogs.js `poseDog`). The
Keys panel shows them (**Plays (when saved)**: the blend, the weight slider, by phase or by time). On the stage
(rig/standIn.js) a saved clip plays over the built-in move as in the world; the built-in move posed for a bake or
under a clip no longer plays the saved clip itself (`F.noClips`), so a bake is the built-in move's.

The test (test/phaseClips.test.js): a horse's walk and a dog's walk baked at one speed and played at three. Each foot's
slide while it is at its lowest (m/s; the mean over 4 s):

| | speeds (m/s) | built-in | clip by phase | clip by time (before) |
|---|---|---|---|---|
| horse | 0.96 · 1.60 · 2.47 | 0.357 · 0.594 · 0.917 | 0.369 · 0.624 · 0.955 | 0.286 · 0.592 · 1.462 |
| dog | 0.60 · 1.20 · 2.00 | 0.894 · 1.788 · 2.943 | 0.920 · 1.728 · 2.812 | 1.724 · 1.716 · 2.150 |

By phase the clip keeps the built-in gait's footing at every speed (within 5 %). By time it matched only at the
speed it was baked at. The built-in gaits themselves are swung by forward kinematics and slide (the horse's feet
about 0.37 × its speed). Planting them needs foot IK on top: a foot locked where it touched down and the leg's
chain reaching it (`ikChain`). That belongs with (c), each creature's gait as a clip plus IK.

**2. The dragon's skeleton** (render/dragon.js). Its body tube and its fins were written vertex by vertex each frame
from the spine's frames. Now they are a `THREE.SkinnedMesh` on a bone at each ring of the spine (`f.bones`,
`spine0` … `spine<rings-1>`, 71 for the 9 m dragon; one skeleton for the body and the fins). Each ring's outline and
its normals sit once in their bone's frame (x the ring's side, y its up, z towards the head). The fins' root and tip
points sit there too, the dorsal fin's normal −x and the ventral +x. `poseBody` still makes the frames from the
simulation's trail (Catmull-Rom between the spine's points, the up carried along it, the bank's roll). It now writes
each frame into its bone's matrix (the breath's swell as the bone's x and y scale) and no longer touches a vertex.
Culling is by the bones (`cullSkinned`). The legs keep their two-bone IK to the ground or a wall, the wings their
beat by `flapPhase` and the head its aim, all as before. The rings' weights are one bone a vertex, so they are made
from the figure's tables when it is built: nothing new is stored in the file.

Match (scripts/creatureFigures/cmpDragonSkin.mjs against 9156d2cf; 24 poses of a bronze dragon on the ground and a
koi one in the air, every world vertex): the body within 5.4 µm (float32), the fins within 7.8 mm (the breath's
swell now also scales the fins' height near the chest, by up to 2.5 %), every other part identical. Cost:
`poseBody` 450–490 µs a call before and 38–53 µs after (node, the bronze dragon). The meshes are the same (382),
so the draw calls are the same. ropes-work/hk-cost2.mjs on dragonSiege, the mean of all frames: 500.6 calls before,
489.0 and 497.8 after. GPU 25.9 ms before, 29.8 and 38.1 ms after: run to run the machine's noise is this large,
so the GPU numbers decide nothing. Each dragon's skinning is about 1,500 vertices more in the vertex shader.

**3. The snakes' skeleton** (render/animals.js `skinSnake`, `poseSnake`). The same for the adder and the grass snake:
a bone at each ring, set along its track each frame (the slither's wave is the track's: sim/animals.js `slither`,
its phase the distance gone, so it is a chain wave already locked to the motion), coiled, risen and striking as
before. The skin's rings sit in the bones' frames, each ring's radius and flattened belly and head once.
Match (scripts/creatureFigures/cmpSnakeSkin.mjs against 9156d2cf; 48 poses: slithering at three speeds and
turning, basking, alert, coiled, risen, striking): within 0.95 µm. `poseAnimal` for a snake took 134–662 µs a
call before and 49–186 µs after.

Tests: test/dragonSkin.test.js and test/snakeSkin.test.js (a bone a ring, the skin where the rings were, the
spine along the trail). Not yet done: the wings' membrane is still written each frame (its rays bend with the
air, which a linear skin does not follow; it needs a bone a ray with the bend as a clip locked to `flapPhase`). The
legs' segments are still placed parts on their IK joints, not bones. Editing the dragon's skeleton in the Rig's 🦴
Keys is not done either: its bones are set from the trail each frame, so a keyed clip would have to be layered over
them (`playClip`'s layer and add).

**4. The dragon's wings and legs as bones, keyable in the Rig; the snake keyable** (render/boneRig.js,
render/dragon.js, rig/dragon.js). The rest of the dragon is now a skeleton too, one hierarchy from the shoulders'
ring (`spine<hub>`, the root): the neck's bones toward the head (a `head` bone), the tail's toward its tip, each
leg's `hip`, `thigh`, `knee`, `shin`, `foot` under the girdle's spine bone, each wing's arm (`wingL0..2`,
`wingR0..2`) under the shoulder's. Each bone's place is set by code in the rig's frame (`userData.R`); the bones
under it take it as their parent's change (`bonesLocal`), a clip plays on those (`playClip`), and the chain is put
back together from them (`bonesFromLocal`), so a keyed bone carries every bone under it. render/boneRig.js holds
this (and `skinParts`: placed parts merged into one skinned mesh per material, a bone each).
- **Wings:** a bone per ray (18 a wing), a leaf whose matrix maps the membrane's (t, t², 0) onto the ray
  bending with the air (x the chord, y the bow, z its normal), and the membrane skinned on them, no longer
  rewritten each frame. Its billow is a pair of bones (+s and −s weights, 3×3 zero) so the normals stay those of
  the rays. The arm, its joints and the thumb are placed parts merged onto their bones. The beat stays by
  `flapPhase`; a saved `wingbeat` clip plays on the arm bones by that phase (`RW.phase`).
- **Legs:** the segments, joints and feet skinned on their bones (scaled along the bone when the IK stretches a
  segment, as the parts were). The two-bone IK to the ground or a wall sets the bones, as it set the parts.
- **Keyable:** the Rig's dragon pane has **🦴 Keys…** (its acts and `wingbeat`): a clip by keys layered or added
  over the trail-driven spine (the trail keeps the hub; the neck and tail turn under the keys), saved under the
  species (`species:dragon`). On the stage it is drawn as a skeleton (`dragonChains`) with its neck, tail and
  wings as IK chains. The snake the same: its spine a hierarchy from 0.3 of its length, the neck and tail as IK
  chains, a clip layered over its track's wave (and its stand-in in the Rig no longer fails: it is given a spot).

Match (scripts/creatureFigures/cmpDragonRig.mjs against f35b1d92; 24 poses × 2 dragons, every world vertex): the
body 4e-13 m, the leg and wing parts 0.06 µm, the claws 2e-13 m. The membrane within 5.4 µm except near the
slotted primaries' tips (two rays blended there): up to 6.9 cm. Its normals are now smooth across the rays (before:
each strip its own): ground mean 6.5° (p95 28.9°), in the air 15.1° (p95 44.8°) from the old ones. The snake
(cmpSnakeSkin.mjs against f35b1d92): 0 m.
Cost: `pose()` 80–93 µs a dragon before, 42–52 µs after (node). 382 meshes for the two dragons before, 258 after
(the limbs' draws 76 → 14 a dragon). dragonSiege (ropes-work/hk-cost2.mjs, the mean of all frames): 479.9 draw calls before, 424.7 and 420.2 after (two runs around the before one); GPU 38.8 ms before, 35.1 and 32.8 after (noise at this size).
A snake's `poseAnimal` 10.6–15 µs before, 16–23 µs after (the hierarchy's local matrices each frame).

Tests: test/dragonBones.test.js (a bone a ray, the membrane on them; the legs skinned and chained; an added clip
swings the tail with the front feet planted; the wingbeat clip locked to the phase), test/snakeSkin.test.js (the
neck and tail chains, a layered clip curls the tail, the hub stays on the track).

**5. The kraken's arms: chains of its rig file, held by its suckers' forces, skinned** (public/examples/rigs/kraken.rig.json,
sim/kraken.js, render/kraken.js). Its rig file now has its arms as chains (`arm0` … `arm7`, 32 points each: what
sim/kraken.js makes its arms from), their flesh (`arm`: `sink`, the weight left over in the sea, 0.15 m/s², its flesh
barely heavier than the water, and in the air, 3.2 m/s², what its muscle does not carry; `drag`, 0.9 and 0.12 /s;
the muscle's stiffness by task and its most), and in each pull clip (grip, gripMast, drag) a `grip` track on the
`sucker` contact: what presses each gripping point on her (its suction, 1 atm, over its cups' 0.5 m²: 50 kN). An
arm's pull and hold go through sim/rigForces.js: `stepRigForces` each step on the arm's clip (its world posed at the
first gripping point, on her), the pull track a spring on the free span's stretch to the arm's cap (as before), and
its suckers' answer by `answerBody`: the pull off her surface against what presses them on (more: torn off, it lets
go there, `slipped`), the pull along her against μ (1.2) of that × e^(μθ), θ how far round her it is laid (a capstan:
half round her the loop takes the pull off her). The arm pulls no harder than its suckers hold (`krakenHold`): one
gripping point 60 kN along her, ten 0.6 MN, ten laid half round her 26 MN (more than its 2 MN cap). So in the first
second of a seize, while few points grip, its pull is less than the old code's; once its arms are laid round her,
the same. The arms' points themselves are still moved by sim/kraken.js (muscle to the task's goals, its numbers the
file's; lengths, her hull, her rig, the bottom), not a rigid-body solver.
The frigate's attack (test/krakenForces.test.js, seeded): the same states (lurk, stalk, rise, seize, crush, drag,
submerge, lurk), the same masts broken, sunk and dragged under, its pull reaching the same cap; her timbers stove in
30 times (29 before), her most roll 0.732 rad (0.728); no arm torn off her (before the limit to the hold, the bare
pull tore single points off a mast 28 times in the seize). The boat's attack is the same step for step.
Drawn skinned: each level of detail (near 128 rings of 16, mid 72 of 12, far 20 of 6) is a `SkinnedMesh` with a bone
at each ring of each arm (1,032 near), set each frame along the chain (its centre, its way on, its sucker side, its
radius as the bone's scale), the rings' vertices fixed in their bones; no vertex written a frame (before: 16,512
positions and normals near). Culled by its bones (`cullSkinned`); the cups stay instanced. Match
(scripts/creatureFigures/cmpKrakenSkin.mjs against 75f490c9, the frigate's attack at 21 moments through stalk, rise,
crush, drag, submerge and lurk, every world vertex at each level): 99.3 % of the vertices near within 1 mm (p95 0.03
mm), normals 0.01° mean. The rest is the old squeeze, the inside of a curl tighter than the arm is thick (round a
mast) pressed flat, which a ring's bone cannot do: 0.72 % of the vertices near, up to 1.5 m (0.43 % mid, 0.05 % far).
The update a frame (node, near): 1,245–2,708 µs before, 598–1,083 µs after. The kraken scene (hm-b.mjs, hk-cost2's
means, at its attack): near (45 m, its attack, crushing): draw calls 141.8 before, 143.1 and 141.5 after; GPU 50.0 ms before, 29.9 and 36.9 after; the frame's CPU (median) 68.2 ms before, 54.2 and 50.9 after; its renderer 2.5 ms a frame before, 1.0 and 1.1 after. Mid (260 m): calls 126.5 before, 127.1 and 127.3 after; GPU 31.7 ms before, 29.3 and 28.5 after.

**6. Feet planted: a foot-lock IK layer over the gait** (rig/beastClips.js `footLock`, render/animals.js `poseAnimal`,
render/dogs.js `poseDog`). After its gait (the built-in move or a clip by keys, by the stride's phase), each foot is
locked where it touched down (its foot within 4 % of its leg of the lowest it has been) and held there as the body
goes on (the distance covered, v × dt, along its forward: from its body to its head), the leg's chain reaching it
(`ikChain`, 4 passes); let go as the gait lifts it, or past 40 % of its leg from where the gait has it (turning,
stopping). In the Rig a shepherd walking on its stand-in keeps 2.5 of its 4 feet locked on average (browser). Only near: the renderer sets `F.footLock` for its nearest level of detail. Its jointed legs (the dog, the
cat, the fox …) were lifted on the way back, not forward (`swingLegs`, `poseDog`: the top's turn makes the foot go
back as it grows, so the fold is now on cos < 0): their feet were dragged forward on the ground.
The slide (test/phaseClips.test.js; m/s while a foot is at its lowest, the mean over 4 s):

| | speeds (m/s) | its gait | its gait, its feet locked |
|---|---|---|---|
| horse | 0.96 · 1.60 · 2.47 | 0.356 · 0.595 · 0.920 (0.37 × v) | 0.055 · 0.031 · 0.109 (0.02–0.06 × v) |
| dog | 0.60 · 1.20 · 2.00 | 0.257 · 0.521 · 0.887 (0.43 × v; 1.5 × v before the lift's fix) | 0.030 · 0.061 · 0.068 (0.03–0.05 × v) |

The cat's legs (0.16 m) lift their feet less than 2 cm and its stride sweeps them back faster than it goes: locked,
its slide 0.6–1.1 × v (1.3 × v free); its gait's own numbers need tuning first. Cost (node): `poseAnimal` for a horse
5–30 µs free, about 90–150 µs with its feet locked (a dog 1.5–7 and 55–150): only near. (The cat: 7.)

**7. The cat's gait tuned in its rig file** (public/examples/rigs/animals.rig.json parted: `catStrideWalk` 2.2,
`catStrideTrot` 2.4 × its shoulder, were the small ones' 0.9 and 1.3; `catSwingWalk` 0.6, `catSwingTrot` 0.7, were
0.38 and 0.55; `catFold` 1.6, its lower legs' fold on the way forward × the swing, was 0.9 in the code). Its paws now
lift 5.5 cm (under 2 before) and its stride is in step with its speed. The felines (the tiger, the lion) share them.
The slide (test/phaseClips.test.js, m/s while a foot is at its lowest, the mean over 4 s):

| | speeds (m/s) | its gait | its gait, its feet locked |
|---|---|---|---|
| cat before | 0.50 · 0.90 · 1.50 | 0.635 · 1.143 · 1.898 (1.27 × v) | 0.532 · 1.066 · 1.344 (0.9–1.2 × v) |
| cat after | 0.54 · 0.90 · 1.40 · 1.80 · 2.60 | 0.045 · 0.071 · 0.103 · 0.162 · 0.230 | 0.029 · 0.074 · 0.076 · 0.042 · 0.102 (0.02–0.08 × v) |

Its walk's floor (0.05–0.08 × v) is its legs': the hip is about a leg's length up, so a straight leg cannot reach a
foot held behind or in front of it (the foot-lock IK then misses by up to 1 cm), and its foot rises 2.8 cm at the
ends of its swing (a pendulum). A bent stance or a lower hip would need its build, not its numbers.
test/fixtures/poseGolden.json written again (the felines', and the jointed legs' lift turned in 2beb3ed4: that test
had failed since).

**8. The apes and monkeys keyable over their solve** (render/apes.js `keyedOver`, render/boneRig.js `flatRig`,
`flatToLocal`, `localToFlat`). They were skinned on a skeleton already (37 bones an ape, 42 a monkey), each bone set
flat in its frame by its pose's solve each frame. Now a clip by keys saved under its species (`species:gorilla`,
`species:macaque` …) plays over the solve (`playClip`: replaced, layered or added by its weight), a cyclic one
(walk, run) by the sim's phase (`m.phase`): its bones made a hierarchy for it (each one's turn and place under its
parent: a keyed shoulder carries the arm and the hand), played, set flat again. With none saved nothing runs: the
bones are the solve's (0 m). Cost (node, an animal a frame, the mean of 7 runs of six, one walking): apes 10.7 µs
before, 9.7 after (11.2 with a walk clip); monkeys 15.7 before, 12.2 after (11.6): the noise. The same meshes and
draws. test/apeClips.test.js. Not done: a stand-in for them in the Rig (their clips are saved and played in the
world; the Rig's 🦴 Keys has no ape to key yet).

**9. The giant spider's legs a skeleton, skinned** (render/giantSpider.js `LEG_SLOTS`). Its legs were an
InstancedMesh a kind of segment, each instance placed from the sim's joints. Now a bone a segment (8 legs × 4, the
palps 2 × 2: 36), set from the same joints (stretched to the segment), and the legs one SkinnedMesh on them (near and
far: two merged geometries, made once); a normal turned by its bone as an instance's is by its matrix (each axis by
its scale's inverse: the leg shader's skinnormal). Match (scripts/creatureFigures/cmpSpiderSkin.mjs against
the instances, walking and hunting, 15 moments near and far, every world vertex): within 0.55 µm. Draws 9 → 6 near,
6 → 3 far. The update (node): 18 µs a frame before, 20 after. spiderForest (hk-cost2 means): draw calls 113.4 before,
107.6 and 105.7 after; GPU 26.4 ms before, 26.5 and 32.3 after (noise). Its legs stay the sim's IK (its feet on
the web, a trunk, the ground): no clip by keys over them yet. test/spiderSkin.test.js.

**10. The sea's octopus and shark, skinned; the sea creatures in the Rig's items** (render/seaLife.js).
- **The octopus** (`octopusFigure`): its parts bones (the mantle, the head, the eyes, each arm's base and its six
  segments, `arm<i>_<j>`: 52), its skin two SkinnedMeshes (its body and arms, its eyes), one geometry for them all
  (`octopusSkin`). Was a mesh for the mantle, the head and each eye and an InstancedMesh a segment: 10 draws an
  octopus, 2 now. Posed as before, then a clip by keys saved under `species:octopus` over it (its arms chains:
  `ikHandles` by their names), a cyclic one by its arms' wave's phase. Match (scripts/creatureFigures/cmpOctopusSkin.mjs,
  the reef's two octopi resting, crawling and jetting, 40 steps, 151,680 vertices): within 0.03 µm, normals 0°.
- **The shark** (`sharkFigure`, `sharkWave`): 12 bones down its spine, each vertex on the two either side of it.
  Its tail's wave was the vertex shader's at the world's time plus a phase hashed from its place, so it jumped at
  random as it swam (up to 3.07 rad from one step to the next in the reef); now its bones carry the same wave, sway
  and beat (its tuning) by its beat's phase run on as it swims. Its skin within 6.6 mm of the shader's wave at the
  same phase (mean 1.0 mm; cmpSharkSkin.mjs). A clip by keys under `species:shark` over it. It is in a group of its
  own: view.js `lazyMatrices` replaces the `updateMatrixWorld` of a renderer group's children with Object3D's, so a
  SkinnedMesh there never set its bind matrix's inverse (it was drawn twice moved, far off: seen in the browser, not
  in node).
- The reef (hk-cost2 means, two runs before, three after): draw calls above 112.4 and 111.0 / 101.2, 102.7, 101.7;
  below 94.5 and 97.3 / 89.8, 91.8, 89.0; bedNear 91.3 and 92.3 / 80.7, 80.9, 80.7. GPU above 37.9 and 35.3 / 36.0,
  37.0, 34.0 ms; below 23.9 and 23.4 / 23.3, 22.1, 23.3; bedNear 22.9 and 21.9 / 22.0, 21.1, 23.1. The renderer's
  update (node, the whole reef, its build included, 40 steps): 1,184 µs a step before, 817 after. Everything else
  in the reef's poses unchanged (scripts/creatureFigures/seaGolden.mjs: 1,960 meshes, 0 difference); the fixture
  written again (a skinned mesh's bones now in it). test/seaCreatureSkins.test.js.
- The Rig workbench's items (public/examples/rigs/index.json): octopus, shark, jellyfish, crab, ray
  (sea-creatures.rig.json), kraken, dolphin, whale, ape, monkey, giantSpider, each to its rig, so its tuning and file
  open there.

**11. The birds' hands a bone a ray; the phoenix a skeleton, skinned** (render/animals.js `birdBones`, `flexRays`,
render/feathers.js, render/phoenix.js `phoenixSkin`, rig/phoenix.js `keysStandIn`).
- **The birds:** each hand's panel was one rigid part on the hand. Now a bone at each span station of it (11 a wing,
  `rayL0` … `rayL10`), each under the one before from the wrist, the panel's vertices at a station its ray's
  (mergeCreature: a part's `userData.vertexBones`), so a turn at one carries the feathers beyond it. In the air the
  primaries bend up under the air on the downstroke and a little down on the upstroke (`tipFlex`, the tip's turn × the
  beat's sweep, in its rig file: animals.rig.json bird, 0.35; each joint's share growing to the tip); on the ground
  they are rigid. The feather cards on the hand (render/feathers.js) ride the ray nearest them. Its skeleton for keys
  (`F.b`): the body, the neck, the head, the tail, each leg's hip and foot, each wing's shoulder, arm, hand and rays;
  its wings as chains (shoulder to the tip). Flapping, a clip saved under its species as `wingbeat` plays over its
  wings by the wingbeat's phase (`F.phase`); else one for its act. In the Rig a bird flies on the spot (its stand-in's
  fly, glide, soar, take off, land and `wingbeat` are the sim's acts in the air: rig/standIn.js), so its wingbeat can
  be keyed there.
  Match (scripts/creatureFigures/cmpBirdRays.mjs against the rigid hand, 11 species flapping, taking off, landing,
  gliding, soaring, standing, walking, pecking; 452,658 vertices as merged and skinned): with the bend off
  (`tipFlex` 0) 0 mm; with it 4.7 % of the vertices move (the hands' in the air), up to 74 mm (the bat's long hand at
  the bottom of a beat). `poseAnimal` a bird 13.6 µs before, 11.3 after (node); its matrices and skeleton a frame
  6.3–8.5 µs before, 12.7–14.6 after (44 bones, were 22). The draws are the same. The aviary (hm-cost.mjs, hk-cost2's
  means; 50 birds, 24 in the air): draw calls 167.7 and 171.5 after, 167.5 before; GPU 34.2 and 34.5 ms after, 31.7
  before; the frame's CPU (median) 29.1 and 30.0 ms after, 24.5 before (noise at this size: its 50 birds' extra
  matrices are ≈ 0.3 ms).
- **The phoenix:** its parts were a mesh each (87: its 70 feathers, its body, its gold, its eyes), its feathers each
  a draw. Now every part is a bone where it is in the hierarchy (the body, the head, the beak, the tail's streamers,
  the legs, each wing's arm, forearm and hand, a bone a feather on them, its spread or fold its turn) and its parts
  are one skinned mesh a material (render/boneRig.js `skinParts`, now with the feathers' own `aSeed`), each vertex
  rigidly on its part: 4 draws. Its feathers' and body's shaders skinned (the flame's flutter in the feather's own
  frame, then its bone's place). Its legs hidden by their bone's scale. A clip by keys saved under
  `species:phoenix` plays over its pose: flying, its `wingbeat` by the beat's phase (`f.flap`), else one for its
  act. The Rig's phoenix pane has **🦴 Keys…** (its acts and `wingbeat`, baked by the stage's own phoenix).
  Match (scripts/creatureFigures/cmpPhoenixSkin.mjs: the stage's phoenix through its 14 acts, 73 moments, 222,691
  vertices): 0.00 µm. Draws 87 → 4. Its update (node) 45.9 µs a frame before, 47.0 after. The aviary at the caged
  phoenix (hm-cost.mjs, means): draw calls 236.4 before, 152.8 and 153.2 after; GPU 32.0 ms before, 39.1 and 31.4
  after; CPU (median) 26.6 ms before, 34.8 and 26.3 after (noise).
Tests: test/birdRays.test.js (a bone a ray, bent up on the downstroke, rigid on the ground; a wingbeat clip by the
phase; a bird flying on its Rig stand-in), test/phoenixSkin.test.js (4 skinned draws, its bones and chains; a
wingbeat clip by the beat's phase); test/fixtures/poseGolden.json written again (the birds' and the phoenix's trees
have their new bones; nothing else changed).

**12. The rays, the dolphins and the whales on bones; the jellyfish and the crabs kept instanced** (render/seaLife.js
`raysFigure`, `rayWave`; render/cetaceans.js `cetFigure`, `cetWave`, `cetSkinGeometry`).
- **The rays:** a bone every so far out along each wing (`RAY_SEGS` 6 a side and the middle's: `ray0`, `wingL1` …
  `wingR6`), each vertex on the two either side of how far out it is. Every ray of the sea is one skinned mesh (its
  copy of the geometry on its own bones, under a root of its own): still one draw, as the instanced one was. Their
  ripple was the vertex shader's, at the world's time and a phase hashed from where each was (so it jumped as a ray
  sped up or slowed: up to 3.13 rad a step); now its bones carry it by a phase run on by its own beat (1.14 rad a step
  at most), the same ripple, rate and wave (sea-creatures.rig.json ray). A clip saved under `species:ray` plays over
  it. Match (scripts/creatureFigures/cmpRaySkin.mjs, 2,400 vertices): worst 0.28 mm, mean 0.040 mm.
- **The dolphins and the whales:** a spine of 20 bones from the snout to past the flukes' tip (`CET_BONES`, down to
  s = 1.04: the flukes reach past the body's end), each vertex on the two either side of it; the bones carry the
  swim wave (`cetWaveAt`: the shader's own, which the skinned mesh no longer runs) and a clip by keys saved under
  `species:dolphin` / `species:whale` plays over it (`swim` by the beat's phase). A whale is one skinned mesh (its
  body and its pectorals, each pectoral's vertices on a pivot bone under the spine: 3 draws → 1). The dolphins are
  many: the nearest 3 within 45 m are skinned figures (a pool shared by the pod), the rest stay in the instanced mesh
  (one draw for the pod; a skeleton each would be a draw each). Match (scripts/creatureFigures/cmpCetaceanSkin.mjs,
  against the instanced wave, through a swim): a dolphin (2.6 m) worst 7.2 mm, mean 0.96 mm; a whale (14 m) worst
  63 mm, mean 8.3 mm (its pectorals: the old wave bent them in their own frame). Their update (node) 84 µs a frame for
  a skinned dolphin and a whale.
- **The jellyfish and the crabs: kept instanced.** A jellyfish's bell and tentacles and a crab's legs move by a few
  numbers in the vertex shader, many of them at once (a bloom, a beach of crabs), one draw a kind; a skeleton each
  would be a draw each (or one skinned mesh of them all, as the rays, with nothing gained: their motion has no phase
  that jumps and nothing to key yet). So they stay as they were.
- Cost (hm-cost.mjs, hk-cost2's means, the reef; after, before, after): from above, draw calls 109.4, 101.1, 106.9,
  GPU 36.2, 35.8, 37.3 ms; at the rays 101.1, 95.7, 99.4 calls, GPU 31.1, 36.2, 36.0; at the pod 125.5, 117.5, 122.1
  calls, GPU 32.8, 34.3, 36.4; at the whale 120.4, 119.0, 89.3 calls (the camera follows it; noise). The near
  dolphins' own draws (and their shadows') are the ≈ 5 more; the GPU's differences are within the runs' noise.
Tests: test/cetaceanSkin.test.js (a dolphin and a whale on their spines: the wave as the shader's, a swim clip by
the beat's phase), test/seaPoses.test.js (the rays' first copy against the file's ray), test/fixtures/seaPoseGolden.json
written again (only the rays' mesh changed: its 2,120 others the same).

**13. The apes, the monkeys, the giant spider and the sea's creatures on stand-ins in the Rig** (rig/creatureStandIns.js,
rig/standIn.js `creature`, rig/objects.js `cr:`, render/giantSpider.js `spiderKeys`, `spiderStandIn`, render/seaLife.js
`seaStandIn`, render/cetaceans.js `cetStandIn`).
- The Rig's lists have a group **Creatures (to key)**: the gorilla, the chimpanzee, the macaque, the capuchin, the
  langur, the giant spider, the shark, the octopus, the stingray, the dolphin and the humpback whale. A pick opens it on
  a stand-in of its own (kind `creature`), its figure as its renderer builds it and moved on the spot by its act (its
  pose by code: the apes' and the monkeys' solve, the spider's own simulation kept at the stage's origin, the sea's
  creatures' waves by their beat's phase); a clip saved under its species plays over it as in the world, and its
  **🦴 Keys…** bakes, edits and saves its clips (the one edited on its keys over its pose's places). Its acts are its
  renderer's (an ape's 17, a monkey's 12, the spider's stand, walk, rush, stalk, wrap, dead; the shark's swim, dash,
  dead; the octopus's rest, crawl, jet; the ray's swim, glide, flap; the dolphin's and the whale's modes).
- The apes' and the monkeys' bones are solved flat; their keyable proxies (render/boneRig.js `flatRig`) are put in a
  hierarchy under the stand-in's root so 🦴 Keys can show and drag them. The spider's bones were matrices from its
  joints, nothing to key: now its body and each segment are proxies of a hierarchy (`SPIDER_KEYS`: `body`,
  `leg0` … `leg35`, a leg's first under the body, each next under the one before), and a clip saved for its act
  (`spiderAct`) plays on them in the world, its segments' matrices made again from them (their lengths kept) and what
  rides its body carried with it. With no clip its drawing is as it was: the same matrices to 0 (150 frames of a hunt
  against 0b312a5f); its update 10.6 µs a frame with none, 45.0 with a clip over it (node).
- The jellyfish and the crabs have no bones (12): no stand-in.
Tests: test/creatureStandIns.test.js (each pick a stand-in with its acts as its clips; for the gorilla, the
chimpanzee, the macaque, the spider, the shark, the octopus, the ray, the dolphin and the whale a saved clip played
over its pose, a key bone as keyed and drawn so, the one edited on its keys).

**14. The kraken's arms squeezed flat on the inside of a tight curl again** (render/kraken.js `ringBends`, its arms'
skin shader). Each frame each ring's bend (the change of its way on over the arc to its neighbours, as the rings
written each frame had it) is put in a texel a bone (`uKBend`: its direction in the ring's frame and 0.8 × the bend's
radius over the ring's); the skin's vertex shader presses a ring's vertex no further in than that, as the old code
did. Match (scripts/creatureFigures/cmpKrakenSkin.mjs against 75f490c9, the rings written each frame: the frigate's
attack, 21 moments, every vertex at each level, the squeeze as the shader does it): near 792,576 vertices, none more
than 1 mm off (mean 0.009 mm; was 0.72 % up to 1.5 m off), mid and far the same. Its update (node, near) 165 µs a
frame before, 238 after (the bends). The shadow's pass does not squeeze (its depth by the bones alone).
The kraken scene at its attack (hm-b.mjs, hk-cost2's means; with 15 below; after, before (0b312a5f), after): near
(45 m) draw calls 140.4, 144.3, 140.9; GPU 39.1, 36.8, 38.1 ms; mid (260 m) calls 127.3, 127.2, 127.3; GPU 31.9,
30.3, 32.2 ms (≈ 1.5–2 ms more on the GPU, near and mid: the skin's texel read a vertex, or the runs' noise).

**15. The kraken's arms' points moved by the rig forces' chain** (sim/rigForces.js `chainPointStep`, `chainLengths`;
sim/kraken.js `armMove`). Each free point of an arm is moved by its forces in sim/rigForces.js: its muscle (a spring
of its task's stiffness to its goal, damped against the frame it works in, no more than its most), its weight (what
is left in the sea or the air) and the drag, its rig file's (kraken.rig.json `arm`); its segments' lengths kept there
too (its root and what grips held; a segment's rest its own, the free span's, or as laid on her). sim/kraken.js gives
it its goals (its task's) and keeps it off her hull, her masts and shrouds and the bottom. The same arms to 1e-6 m
(the frigate's attack, seeded, 1,500 steps, every point every 50: the same hash before and after);
test/kraken.test.js (14), krakenPrey (6), krakenForces (5), rigForces (11) pass with their tolerances as they were.

Left of (c): nothing of (a)–(c) as asked: the jellyfish and the crabs stay instanced on purpose (12). The cats, the
small ones, the dogs, the fox and the hoofed were skinned already (render/animals.js mergeCreature, render/beasts.js)
with their clips by phase (1, 6).

**16. (d) Insects and small fish schools as painted regions, posed in the GPU** (models/swarmPaint.js,
render/swarms.js; the Terrain mode's 🦋 Swarm brush). The one part that stays code: many small things, one phase each,
no bones to key.
- **The region** (the terrain's brush layer, models/terrainLayer.js `swarms`, saved with it): its kind (`insects`:
  butterflies, dragonflies, midge clouds, moths; `fish`: minnows, sticklebacks, sardines, damselfish), its density
  (groups per 100 m²: a butterfly, a cloud of midges, a school), its species mix (a share each), its reach (`near`, m)
  and the brush's dabs (`discs` [x, z, r], thinned to a quarter radius, 400 at most). Fish only where there is water
  (0.3 m at least): a stroke all on land is refused and said, as the reef's; insects anywhere (over water at its
  surface). A stroke over a region of its kind grows it and takes its settings; Erase takes its dabs away; the
  brush's pane lists the regions (remove one). A swarm stroke changes no ground: models/terrainRebuild.js lays the
  terrain's swarms again for its owner (no scene rebuild).
- **The layout** (`swarmLayout`, when the terrain builds; deterministic by the region's seed): groups = density ×
  area / 100 (6,000 instances a region at most), each of a species by the mix, at a spot in the region (fish: one
  with water over it; their depth a share of the water's, kept off the bed and the surface; insects their species'
  height over the ground or the water), its members spread round it (a school flattened, a midge cloud round). 12
  floats an instance: home and the group's phase, its offset and its own phase, wander radius, speed, size, near.
  models/voxelizer.js puts them in the world (`world.swarms`, `swarmsToWorld`).
- **Near the eye** (`swarmChunks`, `stepSwarmChunks`): a region's instances in 16 m chunks; a chunk spawns within
  `near` of the eye (40 m insects, 45 m fish, × the tier's reach) and despawns past 1.3 × near; the shader shrinks
  them to nothing over the last quarter of `near`, so none pops.
- **Posed in the GPU** (render/swarms.js `SwarmRenderer`): one instanced draw a species (an InstancedBufferGeometry,
  the 12 floats interleaved; a Lambert material with its vertex stage replaced): the group's path round its home
  (insects a wandering Lissajous with a bob, fish a flat loop), the heading its tangent, the members milling round
  it, the wings swung about the body's axis by the beat (its Hz, each its own phase), a fish's tail a wave down its
  body. The CPU only fills the buffer when a chunk comes or goes, the tier changes or the weather's share of a species
  moves (`swarmShare`: sim/insects.js insectWeather's season, warmth, rain and wind; butterflies and dragonflies by
  day, moths by night, midges either; fish always). Tiers: 6,000 / 4,000 / 2,000 / 800 / 300 instances a species,
  reach × 1.25 … 0.5. The shapes are a few triangles each, made in the renderer (no figure file).

Test (test/swarmPaint.test.js, 6): the brush refuses fish on land and keeps insects; a region saved and read back the
same; grown by a second stroke, erased; the layout's groups within 2 of density × area, every fish between the bed
and the surface, every insect over the ground, the same each time, capped; the terrain builds them and the world gets
them moved by the object's place (laid again: replaced); a painted region in a simulation spawns all its chunks with
the eye over it, keeps them a little past `near` and despawns them all past 1.3 × near; the weather's shares; the
renderer one draw a species, every instance, no refill standing still or moving under 2 m, one when night falls (the
butterflies go, the midges stay), capped by the tier, its shader posing them. Browser (headless Edge, SwiftShader, a
60 m coast with a 714 m² insect region of density 6 and a fish region of density 3 in the sea; 644 instances):
the shaders compile, butterflies and a dragonfly over the grass, damselfish under the surface; over the regions 12
chunks, 629 instances (the 15 moths not out by day), 6 draws; 300 m off 0 chunks, 0 draws (12 despawned), back again 12.
Cost: none before (nothing drew these). After, 6 draws near (one a species out), none far; the CPU 0.14–0.27 ms a
frame in the mean over those frames, all of it in the refills when chunks come or go (a still frame sets 3 uniforms
a species). Not done: the assistant has no tool for it yet (paintTerrain's brushes do not take its kind and mix);
the reef's own fish schools (sim/seaLife.js, hunted by its shark) stay as they were; fireflies (a glow at night) not
made.

## Phase HN — The kit and the code-made objects from their files (`kitFiles`)

FEAT-200, the paragraph added 2026-12-18 (the user asked whether anything covers src/objects/kit). The method is GZ's
and GX's: an object's file is held to the code that made it before that code goes.

**1. The kit's objects** (src/objects/kit: weapons, shields, headgear, armour, garments, tools, worn gear; and the
pirate figure). The 70 kit objects and the pirate are file recipes (objects/kit/index.js: `{ id, file: true, notes }`,
the rest the file's); the 9 builder files (weapons.js, shields.js, headgear.js, armour.js, garments.js, tools.js,
worn.js, figures.js, pieceHelpers.js: about 1,150 lines) deleted. Held to the code first: all 71 object.glb the same
to the bit as saveDesign makes them from the code (2.0 MB in all); read back as design meshes, every region's triangle
corners the same (max diff 0). operator/wornObjects.js, which drew a worn object from its recipe until the library's
copy came in, reads its file instead (node at once, a page in the background; `source: 'file'`): for the 70 objects,
206 regions, the parts drawn from the file have the same positions, normals and looks as from the recipe (diff 0).
The tests read the files (kitObjects, wornGear, ninja, garmentTransfer, worldEditor). The recipes' kind 'gear' /
'garment' was never kept in an entry (normalizeKind): their tags say it.

**2. The kit a figure holds and carries** (operator/kitGear.js). The tools and wands (toolModel, wandModel) and the
hand weapons (weaponModel) are drawn from their kit objects' files (render/objectFiles.js objectModel; read before a
scene opens by drawsFrom, node at once: render/fileModels.js fileModelNow); their builders deleted. The files were
baked from those builders (objects/bakedObjects.js with looks 'mat': a textured mat() kept as that mat() so it is
drawn as the same shared material, not as its render/pbr.js layer, whose tint the look lost), their parts named, each
at the crease nearest the builder's normals. So the tool and weapon kit objects are now what the figure holds: the
hammer, pickaxe, shovel, crowbar, lantern, torch, rope, flask, pouch, radio, wand and staff, and the shuriken,
dagger, short sword, hand axe, halberd, mace, spear and crossbow re-baked; nine new kit objects for the weapons the
kit had none of (two-handed sword, sabre, rapier, wakizashi, battle axe, war axe, goedendag, war hammer, pike). The
crossbow's string (a line) and a banner spear's banner (its colour the gear's) are still drawn in code.

| against the builder | objects | points (both ways) | triangles / corners | materials |
|---|---|---|---|---|
| tools and wands | 12 | ≤ 6e-8 m | 2,088 = 2,088 | 28 = 28, each the same shared instance |
| hand weapons (18 kinds, the banner spear among them) | 17 | ≤ 2e-7 m (the 5.5 m pike's float) | 17,403 = 17,403 corners, 55 = 55 meshes | 54 = 54, each the same shared instance |

No new materials (the budget stays 118 of 119). Normals: a file's are split at its crease; the mean angle to the
builder's is 0–6° for most, 9–15° for the lantern, flask, staff and the swords (their 10-sided grips and 4-sided rings
want different creases). Cost: the 29 files (480 KB, 903 KB with their levels) are read before a scene opens (31 ms in
node); a weapon is made in 0.04–0.07 ms instead of 0.34–0.38 ms (no geometry made). Browser: castleCourt, rescueTeam,
windowEntry, windowEntry&mode=rig and &mode=objects ready.

**3. The rest of the code-made objects.** The 20 objects objects/codeObjects.js built only to make their files (the
house, the brick house, the brazier, the fence, the 11 pieces of furniture, the couch, the shipyard, the terminal, the
cenote, the climbing gym) are file recipes (objects/fileObjects.js), their builders deleted (codeObjects.js 566 → 29
lines); the 10 CC0 scans' entries are their folders (objects/scanObjects.js; examples.js' import-a-model branch
deleted). All 30 held to the code first: .glb and levels to the bit, entries the same.

`codeObjects.mjs --check`: 175 match the code, 208 files → 74 and 318 (the kit 71, its 9 new weapons, 30 more).
Code: src/ 2,082 lines deleted, 329 added.

**Left**: the shields (shieldModel: painted designs and a chosen picture, its material by the gear), the armour layers,
the cloth over them, the footwear, the helmets and masks and the scabbard (its length by the blade) are still drawn in
kitGear's code, made to his body or coloured by his gear; operator/rig.js setSword still draws the longsword, katana,
gladius, machete and bow. ai/agentKit.js's data (HAND_WEAPONS, SHIELD_KINDS, HEADGEAR, ARMOUR_LAYERS, OVER, FOOTWEAR,
TOOLS, WANDS) is not in the entries yet: the simulation reads it at once, everywhere, so it wants a synchronous reader
first. operator/sculpt.js's fitting and rig/rigEvents.js needed no change (they name the objects, they do not build
them). Of the 74 still made by code, 73 are bakes of what the world still draws with its own builders
(objects/bakedObjects.js, objects/bakedModels.js: the world has to draw their files first, domain by domain) and the
frigate (objects/shipObject.js, GW's domain; test/riggedObjects builds her).

**4. The kit's files read when a figure first carries one (FEAT-210).** The 29 tool, wand and hand weapon files (903 KB
with their levels, ~87 requests) were read before every scene opened (drawsFrom). operator/kitGear.js weaponModel,
toolModel and wandModel now give a group at once and put the file's model in it when the file comes (fromFile: node,
and a page that has read it already, get the model itself, as before); the simulation never waits, a figure's blade or
tool shows a frame or more after he takes it up the first time. test/kitFollow reads the shuriken before its seeded run
(a geometry made after the seed drew from Math.random: the clips' starts moved). Browser: castleCourt and rescueTeam ready.

**5. The ground cover, the web spider and the reef bed from their files.** The mushrooms, grass tufts and wild flowers
(render/groundCover.js; the honey fungus round a tree's foot, render/treeDetail.js), the garden spider in its web
(render/webs.js) and what lies on a reef's bed (render/underseaDressing.js: the cowrie, conch, clam, scallop, urchin's
test, rubble, sponge and stone, with each kind's label, sim material, sizes, colours and zones) are geometries of a
figure.glb beside nature/plants/mushrooms, grass-tufts, flower-bed, nature/spider-web-orb and nature/sea/sea-bed
(render/coverFigures.js: node at once, a page when the world has any; the scene waits, coverFilesReady). Made by
scripts/creatureFigures/makeGroundCover.mjs from the old builders at 1fe886e9 and held to them: 76 attributes (position,
normal, colour) and every index the same to the bit, the flowers' reference heights and the bed's kinds the same.
render/groundCoverMeshes.js (430 lines) and render/seabed/ (9 files, 260 lines) deleted; the six objects' recipes
(the tangle web's too: the world draws a web from its threads, render/webs.js webGeometry, engine code) file recipes,
their bake code in objects/bakedModels.js deleted. 850 KB of figures (the ground cover's three 754 KB, the spider's 43, the bed's 52),
read only by a world that has them. Tests: groundCover, coverLod, webs, undersea, dustLayer, qualityTiers. Browser:
forestFloor, spiderForest, reef ready (the reef's `files` false after ready as on the base, 1fe886e9: not these).

`codeObjects.mjs --check`: 74 → 68 match the code (67 bakes and the frigate), 318 → 324 files. The commit: 797 lines
deleted, 218 added (with the figures' maker and the docs).

**Left, and why (2026-12-18).** The 67 bakes left are of what the world builds from parameters and seeds, not one shape:
the world cannot draw one file in their place and stay the same to the bit, so their builders stay until their models
have a file form that carries parameters (below).

| what | bakes | the world builds it from |
|---|---|---|
| the trees (models/tree.js) | 25 | every tree grown from its kind and seed (TREE_KINDS); the bake is a sample, its foliage clumps a stand-in |
| the village props (render/villageProps.js) | 11 | each placement's seed (seed × 7 + its owner × 13; 48 placements in five scenes), count, length; HI's per-placement building files (storeParts) would be 48 files |
| the voxel models (hedge, dead wood, boulder, burner, metal bar, gas cylinder, range targets, gun rest, dummy, side table, curtain, fountain, walls, wood pile) | 18 | their prims from parameters (length, height, material, seed) and the voxel size (thin(h)) |
| containers (models/port.js containerBlock) | 2 | a block of bays × rows × tiers, seeded |
| the climbing boulder (models/climbRock.js) | 1 | an SDF face and its holds from each rock's spec |
| candle, spike strip, window, clothesline | 4 | a candle's radius, height and wick; a strip's length; a window's voxels; the line's cloth (simulated) |
| the drone desk and jammer (render/campPower.js) | 2 | the camp's layout; the monitors' feeds and lights switched with its power |
| the city's shop, house and apartments | 3 | HI's (models/cityBuilding.js) |
| the film camera | 1 | HE's (cinema/cameraGizmo.js) |

**Part 2 (src/models shapes to files): not started.** 170 files, 19 read their shape from a file (unchanged). Every large one
(climbRock 804, tree 582, carrier 488, port 478, furniturePieces 397, groundTakeover 370, rowBoat 329, catacombs 329)
builds its prims from parameters and the voxel size: a file of its prims is one parameter set at one voxel size. What it
wants first is a decision on the file form of a parametric kind, e.g. its pieces stored once and laid by its layout
(src/rig/rigLayout.js: repeat along a length, mirror, `when` against the params, scale by a param) with a seed's
variation as the layout's, the voxels from the pieces' meshes (models/meshVoxels.js, as HI's buildings: the voxels then
change, as HI's did, and are compared by mass and fire, not to the bit). The kit leftovers (part 3: shields, armour
layers, footwear, helmets and masks, scabbard, belt and harness; agentKit's data in the entries with a synchronous
reader) are not started either.

**The user's decisions (2026-12-19).** (1) The trees, the plants and the climbing rock stay procedural: models/tree.js,
models/climbRock.js, their 25 tree bakes and the climbing rock's are left as they are. (2) The carrier, the port and the
other fixed-shape kinds become files of their own: a kind's parameters the layout parameters of ONE file (its pieces
stored once, laid by its layout's rules: repeat, mirror, conditions, scale), its voxels from the pieces' meshes, compared
old against new (voxels by material, count and mass; the drawn mesh; fire), the shape code then deleted (at most a small
behaviour hook kept). (3) The village props one file each: a placement's seeded variety shrinks to cheap parameters kept
in the scene, laid by the file's layout; the world draws them from their files; compared at seed 1; builders and recipes
deleted. (4) Those parameters declared with defaults and ranges in the prop's file and type, so that the editor's + Add
and parameter panel show them, the assistant's `describe` lists them and `placeObject` / `setParams` set them, saved in
the placement's entry in the scene file and read back when it opens.

**6. The village props one file each (1c32e5f1).** public/library/objects/props/village/: barrel, crate, cart, well,
fence, woodpile, sacks, lantern, stall, forge, hive and dung (new), their 16 shared pieces in props/village/parts
(scripts/makePropFiles.mjs makes them from the old builders at 73239398 and `--check [--voxels] [--burn]` compares).
Their parameters (models/villageProp.js VILLAGE_PROP_PARAMS, the same in each file's entry `params`): every kind a
`tint` (colour, '#ffffff'); barrel `count` 1–4 and `lids` (as made / on / off); crate `count` 1–5; sacks 1–6; hive 1–3;
cart `load` (sacks / hay); fence `length` 1–60 m; woodpile `logs` 0–84; stall `stripes` (red / blue). The layout reads
them: rigLayout's new `"=expr"` numbers (layoutExpr: + − × ÷, brackets, floor, ceil, round, min, max, abs, clamp) and
`{ param, min, max, is }` conditions; a part's `when` (models/buildingFile.js buildingPrims), a piece's `tintWhen`, a
multi-part piece one shape a region (buildingDrawing). render/villageDrawing.js draws them with buildingDrawing and
partsFromDrawing (as HI's village houses); the landing and the cobbles stay code (no fixed shape: the landing's planks
from its length, the cobbles a field). Deleted: the 12 builders in render/villageProps.js (689 → 283 lines) and the 11
bake recipes in objects/bakedObjects.js. Compared at seed 1: 23 cases (each kind, each count, the lids, the hay, the
stall's blue) drawn within 2.4e-7 m, tints within 5e-8. Voxels at 0.1 m, old → new: barrel oak 924 → 924 (242.5 → 234.3
kg), crate 935 → 935 (116.9 → 114.6 kg), sacks 356 → 356, hive twigs 355 → 352 and wood 77 → 70, cart wood 495 → 473
(96.9 → 142.6 kg) and fabric 243 → 245, fence 120 → 120, woodpile wood 848 → 803 and oak 80 → 64, dung soil 1174 → 1170,
well stone 752 → 857, its shingles 494 → 285 (the roof its real 2 cm: 222 → 31 kg), lantern steel 24 → 8, stall fabric
476 → 373 and wood 990 → 698, forge stone 6436 → 6031, brick 828 → 897, shingles 1956 → 1501 (a box's faces half-open now,
a mesh's thin parts their real thickness). Fire (the crate, the fire at its middle): 189 voxels alight at 10 s, 195 at
30 s, none gone, old and new the same. The other placements: their seeded variety is gone (each looks like seed 1);
their counts, the fences' lengths (4, 5, 8, 12, 30, 36 m) and the cart's load are kept; a fence repeats three bays
stretched to its length (a rail may meet a post a few cm off); a hive's count hides skeps without centring the rest; the
dung heap is 2.2 m and the woodpile 1.8 m long (no length of their own any more); barrels 12 and 9 had all lids on, the
stalls 6 and 1 are both red. The scenes' placements still carry a `seed` (unused now). Tests: test/villagePropFiles.test.js
(the files declare the type's params; a barrel placed with count 3, lids off and a tint by the assistant's tools,
described, saved and reopened draws the same; a fence's length set by setParams: 9 posts, kept in the scene file; a
crate's count clamped), test/village, insects, bakedObjects, pbrLook updated. Browser: fantasy ready in 49 s, beeMeadow
17 s, aviary 10 s, no warnings.

**7. The carrier's flight deck a file (7e5791da).** ships/ships/carrier-deck (scripts/makeCarrierFile.mjs; `--check`
compares): the hull's 2 cm plates (red below the 4 m waterline; tags `hidden`, `hull`: render/hull.js draws the ship),
the 3 cm non-skid deck with its hatch cut out, the island's 1 cm walls, its bridge windows (1.2 cm glass), tiers, door
(`door:island door`), consoles, papers and the crates aft, each at its real thickness; new part tags `hull`,
`surface:<look>` (paintedSteel, nonSkid) and `fill:`. Its drawn detail (mast, radars, catapults, wires, nets, number,
hull, the spots), the deck's 226 painted marks, the sea, spawn, portals and fire in its `deck` point; its helicopter
spots its parameter (0–6, each spot's pad and rings a `when`). models/carrier.js carrierDeck reads it (its shape code
deleted: 488 → 369 lines); its params helipads, hatchTo, boatTo, boatLabel (the length, beam, deck height and draft gone:
one carrier, 210 × 48 m, the one every scene places). Compared at the scene's 0.5 m: props, sea, spawn, portals and
ignite the same; voxels steel 65 638 → 65 459 (2493 → 2523 t), deckSteel 40 831 → 40 314, glass 1272 → 536 (the upper
tier was a solid block of thin steel and its band of glass, now hollow), wood 30 → 24, paper 20 → 20, plastic 40 → 80
(the consoles from the island's deck, not a voxel above it); hull cells 62 509 → 61 940. Tests carrierObject, carrierHull,
carrierGasLine, places, sceneKeys, aaaScenes' carrier tests (the deck's grey now 8 bits a channel). Browser: carrier
ready in 40 s, heliBattle 25 s.

**Numbers.** `codeObjects --check`: 68 match the code, 691 files (73239398) → 57 and 720. src/models files that read a
file: 22 → 24 (villageProp.js, carrier.js; by `grep -l "buildingFile.js|fileModels.js|readGlbMesh|objectFiles.js|rigFiles.js|coverFigures"`).

**Left (2026-12-19).** The jet and below deck (models/carrier.js: the jet's params drive its airframe and rockets, below
deck is seeded), the port (models/port.js: 11 kinds, the containers' block seeded), the rowing boat (the hull it floats
by: GW's hull format), the catacombs (seeded, laid by the voxel size), furniturePieces, the 18 voxel models, the
containers, candle, spike strip, window, clothesline, drone desk and jammer: each wants the same treatment (a maker that
writes the file from the old builder, `--check`, the builder deleted). Not done for want of time in HN; the parametric
file form (parameters, `=expr`, `when`, `tintWhen`, multi-part pieces) is there for them.

**8. The bronze brazier a file with its parameters (2026-12-22, branch of agent filesLeft, 05c308b9).** FEAT-200's "the
brazier" (the temple's, the catapult's, the spell hall's and the gravity lab's: models/brazier.js built three bronze
legs, the bowl and its carved hollow as prims from height and radius). public/library/objects/props/lights/bronze-brazier
(the library's iron `props/lights/brazier` is another object and stays): its legs and its bowl stored once
(props/lights/parts/brazier-legs, brazier-bowl: brass, anchored) and laid by its layout for the placement's height and
radius (the legs scaled out by radius/0.3 and up by (height − 0.2)/0.75, the bowl raised to height − 0.1 and widened);
its `params` height and radius with their ranges; its `heater` point at height − 0.05; its own mesh the brazier at the
reference size, `drawn` (what the Objects module shows; its voxels are the pieces'). Made by scripts/makeBrazierFile.mjs
from the old builder (e6aaeb88); `--check` voxelizes old and new at the scenes' four parameter sets: at 0.05 m brass
315 → 308, 308 → 304, 468 → 491, 374 → 384 voxels (within 15 %), the heater the same (position, power, radius, smoke);
at 0.1 m (coarser than a leg) the old prims' count jumped with the grid (50 to 103 voxels, their mass twice the fine
grid's), the file's stays near its fine mass (66–90 voxels, 296–508 kg). Differences: a leg's ends are level (the
prim's were square to it), the hollow is the cup's shape (not a carve: a building file's carves come before its
parts), a leg is thicker with a wider bowl (0.04 m at radius 0.4). models/brazier.js reads the file
(buildingPrims, buildingPoints) and keeps only the fire; BUILDING_FILES reads it before a scene; the catapult moves a
file's prims (bounds, test). Tests: test/brazierFile.test.js (new: the entry, the voxels at three placements, the rim
with the height, the heater at the file's point, the catapult's brazier beside its frame), temple, catapult,
voxelShell, spellHall. Browser: gravityLab ready in 33 s (3 braziers' fires), spellHall 174 s (1), gravityLab objects
mode 20 s.

**Inventory of what is still made in code (2026-12-22, grep).** `codeObjects.mjs --check`: 0 match the code, 782 are
files (whole): every object of the 📦 Objects list is a file, as are the 37 rig files of the Rig list (public/examples/rigs).
What the user sees in the Rig stage still drawn in code: the Rig's motor launch (rig/vehicleMeshes.js buildBoatMesh:
hull, cabin, outboard; the boats' rig work is FEAT-175/176/203's) and the stage props (the heli pad, the dragon's walls,
the phoenix's perch, the tank's track shoes and muzzle flash, motion overlays: drawing aids, not objects). The
creatures FEAT-200 still listed as left (apes and monkeys, the giant spider, the dragon) are drawn from their figure
files already (render/apeAnatomy.js, giantSpider.js, dragon.js read figure.glb: GY); that line was stale. The world's
own builders: src/models 173 files, 25 read a file, 78 still lay shape prims in code (the largest: tree 582 and
climbRock: procedural by the user's decision; fantasyIsland 454, port 371, carrier 369, rowBoat 329, catacombs 329,
clothWorks 321, militaryBase 323, beach 264, seaColossus 257, island 257, hallway 254, castle 253, waterWorks 242, docks
236, rail 226, surveillance 222, climbGym 212, car 191, spaceship 189, campIsland 177, frigate 175; the small props: burner
15, wall 23, boulder 25, crate 25, fence 25, sideTable 26, phoenixPerch 27 … gasCylinder 79, catapult 94, dustyAltar 105);
src/render 247 files, 160 make three.js geometry (cityProps 49, church 37, enemies 30, frigateCrew 24, props 21, ossuary
17, campPower 16, waterworks 14, pilotFigure 13, doors 13, heliMesh 12, cityLife 12, …: many are drawing aids, instancing
and effects, which stay). Each kind's shape wants the brazier's treatment (a maker from the old builder, `--check` on
the voxels, the builder deleted); the places (castle, hallway, waterWorks, militaryBase …) are FEAT-205 (c) world data.

## FEAT-211: piece uses in the assistant (2026-12-21)

Piece styling requested in features-plan FEAT-211 to FEAT-213. FEAT-211 is done, FEAT-212 and FEAT-213 are open.

- `assistantObjects.js`: `setObjectPieces { use: { piece, use, axis?, pin? } }` sets a piece's `rig` through `normalizePieceRig` (bad use refused; `axis` for pivot, `pin` for cloth); `getObject` lists each piece's `use` and `rig`; new read tool `objectRig` runs `prepareRig` on the pieces and returns `describePrep` summary, bones, IK, parts and uses. Entry-only applies now also set the open document's `entry`, so reads and the panel show the saved pieces.
- `assistantTools.js`: `objectRig` added to the tool table and `objectParts` group; `setObjectPieces` schema has `use` (`PART_USE_KEYS`).
- `test/assistantObjects.test.js`: FEAT-211 test and the tool names list. Pass: `node --test test/assistantObjects.test.js test/assistant.test.js`.

## FEAT-213 (2026-12-22, in progress)

- src/objects/headFace.js: pure head-face module (head piece detection, simple jaw/lids/eyes rig from the piece shape, normalize/store/resolve, viseme re-exports from operator/faceAnim.js).
- src/objects/panel.js: Head section (make face, expression, speech line, lip-sync track).
- src/models/modelLibrary.js: headFace kept on the entry.

## Phase HO — The motion map in the Rig (`motionMap`)

Branch `motionMap`; P1 items of the [features plan](features-plan.md): FEAT-165 (the motion map) done, FEAT-169 (a mapped
object in the Rig) in progress, and FEAT-181's acceptance test walked again through them.

- **The parts' forces (FEAT-165)** (objects/motionMap.js, pure): each mapped part sways as a damped spring pushed by the
  wind's drag (`swayParams`, `stepSway`, `gustAt`): its phys's wind response (none, bend, flutter), stiffness (its
  natural frequency 0.35–2.75 Hz, slower by the fourth root of its mass, and how far it gives: 1 − 0.85 × stiffness),
  damping (its damping ratio 0.15–0.9) and mass (`kg`, else `ROLE_MASS`: a trunk 120 kg, a frond 2); its bend
  maxBend (0.3 rad, a flutter 0.35) × give × (v / 25 m/s)² (at most 1.3 of it in a gust), gusts on top, a flutter over a fluttering part, a push (a hit) on its bend's speed.
- **A rig file read into the map** (`motionFromRig`, `motionPartOfRigPart`): `motion.rigFile` ('file#rig', kept by
  `normalizeMotion`), its parts mapped by their use (bend: a trunk or a mast; flutter: leaves; hang: fruit; cloth: a
  sail; line; a pivot by its name), the model a plant when what bends carries leaves. The Objects editor's **Save rig
  file** does it (FEAT-181's last step now maps the object). `setMotionPartPhys` (one part's forces by name),
  `autoMotion` (auto-suggest first: names, a plant's rules, the rig file). Physics › **Motion map** in 📦 Objects: its
  model, ✨ Auto-suggest, its parts and forces listed, its skeleton named, 🦴 Open in the Rig. The undo of the settings
  now keeps `motion` too (it was left behind: an undone wind came back from the map).
- **A mapped object in the Rig (FEAT-169)**: `mappedInRig` (a plant, soft, cloth, a person's map, or one a rig file
  names; not a building, not a fitted rig's, which are listed as before); rig/objects.js `rigTargetForEntry` gives
  it a stand-in `rigged` of kind `mapped` (its model, its rig file: the first file naming the object when the map
  names none), listed under Rigged objects as "mapped: plant". render/riggedObject.js `buildMappedFigure`: its rig
  file's skeleton (the palm's 11 bones, its trunk's IK chain), else `mappedSkeleton` from its shape (a trunk of four
  and a crown; a top bone); its mesh skinned by objects/mappedSkin.js (a merged plant separated again by its shape as
  the rig was prepared — trunk vertices on the trunk chain blended across each joint, each frond's on its bone —;
  else by the nearest bone segment; painted `motion.weights` laid over), `boneSway` (each bone's part and share of
  its bend), `poseMapped` (each bone turned about the level line across the wind, a frond fluttering about its own
  axis). Its clips (objects/rigFit.js `RIG_CLIPS.mapped`): still air, in the Rig's weather (rig/weatherPanel.js
  `rigWeather`, `setRigWeather`: the Weather tab's wind and direction), breeze 5 m/s, strong wind 12, gale 24
  gusting, a hit. rig/mappedPanel.js on its stand-in: the Rig's wind and direction, each part's response, stiffness,
  damping and mass, live and kept on its entry's map 0.6 s later (editor/modelStore.js).
- Tests: test/objectMotionRig.test.js (5: the forces — a gale bends a trunk more than a breeze, a stiffer one less, a
  heavier one slower, more damping less overshoot, a rigid part stands, a hit comes back; the palm's rig file read
  into its map and kept by `normalizeEntry`; the Rig's listing, clips and rows, the tank and the frigate on their
  pivots as before; the palm's 136 796 vertices skinned (each trunk bone and each frond has its own; weights sum to
  one; painted weights over) in ~0.2–1 s; the palm built with three in node: still in still air, its crown downwind
  in a gale (+x) and in the Rig's wind (+z), less with a stiffer trunk). objectMotion 8/8, rigStandIn 9/9,
  rigWorkbench 10/10, groups 12/12, objects 13/13, motionViz 3/3; rigPrep 6/7 and objectsPanel 4/5 fail as they
  do on main without these changes (the frigate's .glb textures in node: `self is not defined`; objectsPanel's
  module test).
- **FEAT-181's test, through FEAT-165/169**: the palm — Separate plant → a use per piece → Prepare rig → Save rig file
  (now its motion map: plant, Trunk bends, six fronds flutter, `palm-tree#palmTree`) → listed in the Rig, swaying in
  a gale and in the Rig's wind, its forces edited there → Make group (Palm grove). The tank and the frigate: their
  pieces, Prepare rig, Save rig file and Make group as GS has them; in the Rig on their pivots (`rigged:pivots`,
  steer, guns, brace…), not swayed by the weather (2026-12-23: the frigate's sails, flags and cords in it; the tank
  stands, nothing on it the wind moves: below).
- In Edge (headless, SwiftShader): the palm listed in the Rig as "Palm tree (mapped: plant)" beside the Tank and the
  Frigate on their pivots; its section with Trunk and six fronds; still in still air, bent downwind in a gale, towards
  +z in the Rig's 24 m/s wind; the trunk made stiffer there and kept on its entry; the tank opened after it; no page
  errors. Seen: where a frond's sector cut runs across a frond, a few triangles stretch between two bones.

- **The Rig's weather on a rig of pivots and on an animal (FEAT-169, 2026-12-23)**: render/rigShipWeather.js
  `shipWeather` (on the 📦 frigate's stand-in, rig/standIn.js; `isFrigateEntry`: her id or a rig file driven by
  vehicles/water/frigateLayout.js): her simulation (vehicles/water/frigateSim.js `Frigate`, all sail set, held as in a dock) stepped in
  the Rig's wind (`localWind`: turned into the stand-in's frame), her yards trimmed to it once a second or braced as
  her 'brace' clip swings them, the rain wetting her canvas; her sails' nets drawn by the world's hanging cloth
  (render/hangingCloth.js ClothSheets, in her layout's frame under the figure's root: `layoutOffset`, by her fore
  yards' pivot, [−5.51, 5.45, 0]); her 262 lines along their leads sagging by their tension (vehicles/water/rigging.js
  linePointsNow, sagLine), ten times a second, one line mesh; her ensign and pennant the world's (render/frigate.js
  buildFlags, waveFlags on a host of their own) down the apparent wind; the figure's yard pivots and gaff set to her
  yards' braces and her spanker's swing; the baked sails and flags hidden while the wind blows (over 0.5 m/s or
  rain), shown again in still air. The tank: its parts all rigid (`pivotsWindParts` [] — no antenna, tarp or flag
  on it), no layer; its Skills row "In the wind: stands" (the frigate's "sails, flags, cords"). rig/rigWind.js
  `beastWind` on a dog's or an animal's stand-in (a fitted one: the camel): after its clip's pose, its tail streamed
  downwind and lifted in a headwind (fluttering in gusts), its ears laid back, its head lowered and its body leant
  into the wind, each a damped spring of objects/motionMap.js (`swayParams`, `stepSway`: Tail, Ears, Mane, Body; its
  motion map's part of that name its forces instead); walking into the wind its stride shortened (`windPace`: a
  third off in a 25 m/s headwind); its fur shells blown by the Rig's wind (F.windLocal, render/furShade.js
  FurSpring), not the view's. `?rigDebug=1` puts the stand-in on `window.__rigStandIn` (rig/stage.js).
- Tests: test/rigWind.test.js (6: the frigate in a 14 m/s beam wind — her simulation stepped, the main topsail
  bellied 0.8 m+ to leeward, 10+ sails drawn, her main yards and the figure's braced alike, a cord sagging, her
  ensign streaming to port, the baked canvas hidden and back in still air; the wind in a turned stand-in's frame;
  the tank: no layer, its row; the camel in still air untouched, walking into a gale (tail lifted, ears back, head
  down, leant in, stride < ¾), a side gale (tail downwind, leant in, head not lowered), a breeze less; the fur's
  wind and a motion map's tail; FEAT-181's walk-through: the palm swayed, the tank still, the frigate's layer, each a
  group of three). test/rigPrep.test.js now 7/7: GLTFLoader's texture read in node (`self`, `createImageBitmap`
  stubbed in the test), so the ship's walk-through runs. objectMotionRig, objectMotion, rigStandIn, rigWorkbench,
  flightEnv, frigateSails, ropes, lines, groups, objects, motionViz, surfaceTraceFx pass; groupsStage's palm-grove
  preset fails as before.
- In Edge (headless, SwiftShader, ?mode=rig&rigDebug=1): the Frigate in a 16 m/s wind — her 14 sails drawn as cloth
  bellying, her cords, braced to −0.61; her 'brace' clip: the sim's fore yard and the figure's at 0.357 alike; still
  air: the baked sails back. The tank in a gale: no layer, nothing hidden, "In the wind: stands". The camel walking
  into a 24 m/s gale: tail lifted ~0.7 rad, ears back 0.46, neck down 0.25 more than its walk. The palm in a gale:
  10 of its 11 bones turned. No page errors.

**Left**: rain on a mapped object or an animal (only the frigate's canvas wets: no trace map, the Rig has no world for
render/surfaceTraceFx.js's sampleEnv); a beast's mane in the wind (its hide's long hair stirs by time only); a template
animal's tail (render/animals.js: F.tail, not RIG_BONES) only its fur; the world's frigate flags always stream aft
(render/frigate.js flagWind is never set by render/frigateSail.js; the Rig sets it); soft and cloth models sway on a
top bone in the Rig, not on sim/softBodies.js or sim/hangingCloth.js; a joint of a rig file dragged in the Rig is the
Skeleton & IK's (rig file), not written back to `motion.rig`; a merged plant other than a palm is skinned by its
shape the palm's way (its fronds sectors round the trunk's top).
