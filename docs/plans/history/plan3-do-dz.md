# Plan 3, phases DO–DZ (history)

*History: this is part of [Plan 3](../PLAN3.md), split by phase group; the index of all phases is in [the history](README.md).*
*Before: [Plan 3, phases DA–DN](plan3-da-dn.md). After: [Plan 3, phases EA–EN](plan3-ea-en.md).*

## Phase DP — Climbing that moves like a climber: technique, the planned route, the crag's rock

(Branch `climbTech`; TODO "Next" item 10, the user's request of 2026-12-03: *the Crag's climbing movement is still
not natural*.) The technique studied from climbing coaching sources and written down as the rules the climbers
follow, with the sources, in [docs/engine/people-and-ai.md "Climbing technique"](../../engine/people-and-ai.md#climbing-technique-the-rules-the-climbers-follow-aiclimbtechjs-aiclimbplanjs);
then built into them.

**The rules** ([ai/climbTech.js](../../../src/ai/climbTech.js)): a hand's grip by the hold, which way it faces from
his body and his skill (`gripFor`: a jug wrapped; an edge open-handed by a beginner, half-crimped, full-crimped
by a strong climber on a small edge, at the crux or pumped; a sloper open-palmed; a pinch; a two- or three-finger
pocket; an undercling palm up; a vertical edge a side-pull or a gaston; a crack a hand jam), each with its
strength and pump in his statics (ai/climb.js contactOf, stepPump) and its frame for drawing (`handFrame`);
each foot's edge (`footEdges`: the inside edge, a backstep on the outside edge with the hip turned in, stemming
across a corner; the drop knee, heel and toe hooks as before) and frame (`footFrame`: the toe on the hold, the
ankle back off it); the flags (`flagOptions`: outside, rear, inside, the leg's weight moving his centre of mass)
tried in his statics where one foot is free, and in the plan where a reach would barn-door; the support
(`supportOf`: his weight's line within his holds, over his feet: a cost in ai/climb.js bodyPosition); a move's
kind by its reach (`moveKind`: static, lock-off, deadpoint, dyno, match, high step, rock-over, foot swap);
fatigue over the climb (`stepTired`).

**The route planned before the climb** ([ai/climbPlan.js](../../../src/ai/climbPlan.js), its worker
[ai/climbPlan.worker.js](../../../src/ai/climbPlan.worker.js)): a beam search over his stances (three a depth, one
per pair of hand holds first; the limbs by turns, the best few holds that hold him; every limb and hold where
none does), each move's cost by the load on his arms, the grip for his skill, the hold, the move's kind and two
of a kind in a row; rests where he would tire on a good stance, the crux the dearest move. In a worker in the
browser; kept on the rock by lane, level and body. The scene's climbers read it at the foot (looking up the
wall); a squad's man on his first holds. He climbs it (the planned hold and grip each move, a foot off to flag
where the plan says) and reads it again from where he hangs when a hold breaks (`breakHold`), a planned stance
does not hold him, or he is stuck.

**His movement** ([ai/climbAI.js](../../../src/ai/climbAI.js)): the weight shift onto the other three before a
reach, then the reach; a deadpoint (a dip, the drive past, the hand caught at the top) and a dyno (the other
hand off a moment); a rest: each arm in turn off its hold, hanging and shaken; slower as he pumps and tires, now
and then a tired foot set down off its spot and put right. Drawn near the camera (render/enemies.js
`CLIMB_NEAR` 16 m) with each hand turned to its grip and each foot to its edge (operator/rig.js `orientBone`),
the knees by the flag or the backstep, the elbows by a gaston or an undercling.

**Shown in the view** ([render/climbRoute.js](../../../src/render/climbRoute.js), the toggle
[ui/routeToggle.js](../../../src/ui/routeToggle.js) 🧗 Routes in the editor's Scene tools and the Rig's bar; Help
*Climbing routes*): the route as a numbered line over its holds and ghosts of him (rig/animGhost.js, posed by his
own IK) at the stances along it.

**The crag's rock** ([models/climbRock.js](../../../src/models/climbRock.js) `relief: 'natural'`): an arête, a
dihedral with a crack up its back, a roof band on the overhang or a bulge, a rest ledge, the rock's swell; holds
by Poisson-disc spacing as the rock's own (new: flakes, underflakes, the shelf), each feature turned with the
relief; the plain rock unchanged. The crag's three rocks are natural now (public/scenes/crag.scene.json
re-exported).

**Cost**: (node, warm) a route read in 2.4–5 s of a worker (1,100–2,800 of his statics); the crag's three
climbers a median 0.12 ms a 0.2 s sim step, p90 9.5 ms, p99 22 ms, at most 39 ms (a move), against the greedy
climb's median 0.06, p90 52, p99 108, at most 159 ms before (it tried every hold in reach each move); his pose
with the grips' and the feet's frames ~7 µs a climber; the grips and feet drawn only within 16 m; the route
view's ghosts built once a route, only with the toggle on.

**Tests:** test/climbTech.test.js (7: grips by hold and skill, the palm into the hold, the feet's frames, move
kinds; a flag that takes weight off his arms, a drop knee on its outside edge; natural rock; a planned route to
the top within his reach and over his support; techniques, flags, drop knees and rests on the crag's routes; a
hold broken on his route; the ghosts' stances); climbTech, climber (the crossing check allows a rear or inside flag on purpose), overhang (the
fall's trigger at 2.85 m: the planned route tops out from lower), climb, climbAI, climbRock, rockClimb,
sceneLook, scenes, sceneFiles, help, animations, throws, rigOverlay pass.

**Seen in the browser**: (headless GPU Chrome; %TEMP%/claude/climbTech-work/shots/) before: `before-seq0-*`, `before-seq2-*` (the cliff's and
the overhang's climber on the old slabs, holds in rows), `before-close-flag`, `-dropknee`, `-heelhook` (no
grip of a hand to see: none was drawn). After: `after-seq0-*`, `after-seq2-*` (the natural faces: the arête,
the corner and its crack), `after2-close-flag` (a rear flag), `after2-close-dropknee`, `after2-close-heelhook`,
`after2-close-crimp` (a full crimp), `after2-close-sloper-or-gaston` (an undercling), `after-route0..2` (the
routes numbered over their holds, ghosts of him along each; 114 skinned ghost meshes in all). The headless page ran
63 ms a frame median (p95 118) with the route view on (no browser baseline taken). In the first run the slab's
climber climbed without his plan: one worker read the three routes one after another and he gave up waiting; now
up to three workers and 12 s at the foot. The close views are crowded by the ghosts (the toggle was on, kept in the
profile); the ghosts are five a route now and the numbers larger: not seen again.

**Left:** (done in [DS](#phase-ds--leftovers-of-didq): the squads' men and your own climb on the planned route, your hands on their grips; the route view seen) The fingers are not bones (each hand turned whole to its grip); lay-backs and stemming arise from
the holds, not chosen as moves of their own; the squad's lanes still found greedily (climbLanes); the player's
own climb (walk/rockClimb.js) does not use the plan or the grips; the shake-out not the G-Tox's below and above
the heart; a route is read in 2–5 s of a worker (a slower machine: longer at the foot); no hold breaks by itself
in the scene (breakHold is there for a story or a test). The hands' grips seen only from behind (the crimp: the hands up, the fingers over the edge), not judged close from the front.

## Phase DO — Films scripted in the editor: the film pane, the script as data

(Branch `filmScript`; docs/TODO.md Next, item 9, the user's request of 2026-12-03: films scripted in the
editor, with a navigation pane.) In docs/engine/editor-and-tools.md, [Films scripted in the editor](../../engine/editor-and-tools.md#films-scripted-in-the-editor-the-film-pane-and-the-script-track-plan3-do).

- **The script as data** (src/cinema/filmScript.js): a script track of beats (a length, fades, weather,
  a look, a setup, an early end) whose cues come at a time, after a mark, on an event of the world (the
  Story's events, matched by fields), when a flag is set or someone got there, and do actions: a line,
  a caption, walk, run, stand, board or leave a vehicle, fire, play a clip, spawn or remove an object,
  an effect (explosion, fire, spell), the weather, the time of day, a sound or music cue (audio/cues.js),
  wait until, later, a flag, a mark, or a film's own code by name (a hook). In a scene file it is a
  sequence's `script` beside its camera clips, or a film of places' `scene.film`.
- **One player**: `stepBeat` (each cue once when due, the beat's step, the timers, the waits) is the
  intro's and the office's directors' step now, and src/cinema/scriptPlayer.js plays a sequence's script
  on the place's world while ▶ Play movie cuts its clips (cinema/director.js), the agents it names taken
  by name and given back at the end.
- **The coded films became data**: the intro's and the office raid's beats, cues and shots are their
  scene files' `film` (public/scenes/intro.scene.json, officeMovie.scene.json); introScript.js and
  officeScript.js keep only the hooks the files name (INTRO_HOOKS, OFFICE_HOOKS) and `introScript(film)`,
  `officeScript(film)`. A one-off converter (in the agent's work folder) turned each function of the
  coded scripts into a named hook, and every cue that only said a line, set a caption or a mark (found
  by playing it against a recording stand-in) into data; the intro's talk and lightning became data with
  small hooks. main.js plays a scene's own film (an edited scene its edit). scripts/scenes.mjs export
  keeps a file's film; check compares the rest with the code.
- **Checked against the code**: both films recorded headless before the conversion (every mark with its
  time, every 5 s the cast's positions and the camera) and after: the intro whole (317.2 s) and the office
  raid to its upstairs beat (118.6 s) the same to the hundredth, and its later beats jumped to and played
  on (upstairs 12 s, the car park 30 s, the lab 12 s: the lab steps at ~25 s a second of film in node, so
  the whole raid is not run in one go) the same too (test/filmScript.test.js plays them from the files
  against test/fixtures/filmScriptRef.json, to the night and to the helicopter call). test/officeJump.test.js's
  first test fails at upstairs' "the blows" with the converted script and with the coded one alike.
- **Seen in the browser** (headless, %TEMP%claudeilmScript-workshots): the pane with a script of three
  beats and its lane (1), a beat's form (2), a cue's form (3), the search (4), ＋ Shot from view (5), the
  office raid's film in the pane (6) and playing from its file (7). It caught a quote that broke main.js.
- **The film pane** (src/editor/filmPane.js; 🎬 Movie › 🗂 Film pane): the sequences and clips, the
  cameras (look, draw a path, a key at the playhead), the script's beats and cues, a film's beats, cues
  and shots, in a tree with the help's search (src/ui/navPane.js's words and marks) and folding; a click
  moves the playhead (or plays a film from there), a drag reorders; the form of a beat or a cue below
  (its when, its actions, its look). **＋ Shot from view**, ＋ Beat, ＋ Cue.
- **The script lane** under the clips (editor/cinemaPanel.js): beats as bands, cues as diamonds dragged
  in time; a look per sequence and per clip (src/cinema/filmLook.js: the camera's grades as the names,
  the slot for item 12's drawn styles).

Tests: test/filmScript.test.js (the script track and the looks through the scene file and back; the
player: cues at their times, on an event, after a mark, waits, flags, a walk, an early end; the editing
sums; a film's hooks and event marks; both films' files with every hook; both films from their files
against the coded runs); test/sceneFiles.test.js (a film's file has its film).

**Left:** (done in [DS](#phase-ds--leftovers-of-didq): the pane edits the shots, a place script's walks go round what is in the way, Edit world's playhead previews the script, officeJump's upstairs blows) Much of the two films' working is hooks (setups, fights, rope work), named in the files but
code; the pane does not edit a film's shots; a place script's agents walk straight lines; a ScriptPlayer
does not rewind under Edit world's playhead.

## Phase DQ — The body's anatomy checked against real anatomy

(Branch `anatomy`; TODO "Next" item 13, the user's request of 2026-12-03.) Every bone, vessel, organ and muscle
of the hit anatomy ([sim/anatomy.js](../../../src/sim/anatomy.js)) checked against ANSUR II (the men's public data,
the means computed, scaled to the average man's 1.80 m) and the anatomy texts and references (Gray's, Kenhub,
Radiopaedia, published vessel diameters, bone bending tests, TCCC on junctional bleeding); the reference table
with its sources in [docs/engine/people-and-ai.md "Checked against real anatomy"](../../engine/people-and-ai.md#checked-against-real-anatomy-the-reference-plan3-dq).

**Wrong, fixed:** the brachial artery ran on the outside of the upper arm (now medial, in the bicipital groove,
to the front of the elbow); the abdomen had no vessels (the abdominal aorta to its bifurcation at L4, the
inferior vena cava, the iliacs); the chest's only bone was the spine (the rib cage, the sternum, the clavicles,
the scapulae, the spinous processes); the lungs and the liver were 14 cm spheres (the lungs ~2 L each, filling
~59 % of the cage's cross-section; the liver 1.5 L under the right ribs, two lobes); the trunk was round, 34 cm
deep (an ellipse, 25 cm: ANSUR II), so every organ was ~5 cm too deep; the head's capsule reached 1.86 m and hung
over the throat; the pelvis's bone was a ring 5 cm thick under the skin (its wings, rami, sockets and sacrum now);
the tibia in the shin's middle (front and medial, under the skin); the lying pose squashed the trunk.

**Added:** the subclavian and axillary arteries and veins, the common femorals at the groin, the carotids' roots,
the brachiocephalics, the pulmonary arteries, the venae cavae, the popliteal artery and vein, the deep femoral,
the femoral and saphenous veins, the brachial and basilic veins, the anterior and posterior tibials, the ulnar,
the vertebrals; the brainstem, the trachea, the stomach, the pancreas, the bladder; the heart on its long axis;
the muscles as volumes (a sector of each segment; the glutes and the psoas as shapes): a wound records the
muscles it crossed (`muscles`), the bones and cartilage (`bones`, `cartilage`), and each one's depth. Each vessel
runs along its way (`run`: its angle and depth where it turns), so the femoral is anteromedial at the groin and
medial down the adductor canal.

**The structures** (`STRUCTURES`, moved and scaled with the segment each belongs to, `structuresOf(B)`): tubes
(polylines with a radius) and ellipsoids. A wound meets them by ray (an ellipsoid's interval, a tube's closest
approach; only those whose box its way crosses; posed once a body and stance), where its way is inside him; an
organ not where its `excl` are (a lung is not where the heart or the liver is). The segments' own bones, vessels
and muscles by centimetre steps, refined to a quarter step where met.

**Bleeding and the drill**: every vessel's rate by its diameter (∝ d² from the femoral's 2.5 L/min at 8 mm, a
vein a tenth); a wound is `junctional` where an artery is cut that no limb tourniquet reaches (the groin's common
femoral, the external iliac, the axillary, the subclavian, the carotid, the trunk's); `physiology.js
tourniquetable`: a tourniquet only on a limb's non-junctional bleed (self-aid and the drill), packing for the rest;
the venae cavae do not clot shut.

**The views** ([render/anatomyVision.js](../../../src/render/anatomyVision.js)) draw the model, not a picture of
their own: the x-ray's ribs, sternum, clavicles, scapulae and pelvis from the structures, the trunk's soft tissue
an ellipse; the echo's great vessels, the organs as their ellipsoids (faintly filled, so the lungs and the liver
read as shapes) and each muscle's sector as a shell. Still 2 draws (x-ray) and 5 (echo) a man; ~32 k and ~37 k
triangles near (were ~21 k and ~15 k).

**Cost**: (node, the same machine under load) a rifle round's way through him ~50–60 µs against ~45–50 before
(~1.2×); `hitAt` as before (~40–50 µs for a marched shot); the structures posed once a body and stance.

**Browser check** (headless GPU Chrome, squadRange with `?vision=`): before and after, the x-ray and the echo
front, side, back, the chest close and low side: `%TEMP%\claude\anatomy-work\shots\before-*.png`,
`after-*.png`, `after2-*.png` (after the organs' fill). The x-ray shows the cage, the sternum and clavicles,
the scapulae, the iliac wings; the echo the aorta down to its bifurcation, the subclavians and axillaries to the
brachials on the inside of the arms, the iliacs to the femorals, the lungs and the liver faintly. The figure's
own animated pose and the vision's stance pose do not match exactly (as before).

**Tests:** test/anatomy.test.js (8: the brachial medial, the femoral anteromedial, the popliteal behind the knee;
a frontal round meets a rib or cartilage ~65 % of the time at the midclavicular line and passes between the rest;
the sternum and the clavicle under the skin, the scapula from behind, 12 ribs a side; the organs' volumes, the
lungs most of the cage's cross-section, the liver under the right ribs and from the side; the abdominal aorta
and the vena cava cut by a round through the abdomen; the heart and the kidney at their depths; the armpit and
the groin junctional, packed, the mid-thigh a tourniquet; the muscles a wound crosses); anatomyVision, body,
bodyLayers (the femoral's depth by its run, the steps refined), physiology (the femoral and its neighbours drain
1–2 L in 30 s; the heart shot inside the trunk), glassHail (the men 18 cm from the wall: the trunk is 25 cm
deep, not 34) changed; wounds, casualty, bodyCombat, bodyRagdoll, destruction, intel, takedown, swords, combat,
carCrash, ballistics, suppression, candleHits, comms, dive, retreat, fireSupport, heliHits, magic, soldier,
bodyWeatherFig, sculptFigure, sculptPanel, scenes pass.

**Left:** the diaphragm as a sheet; the heart's chambers; the oesophagus; the spinal cord's own effects (a hit
spine is a fracture, no paralysis); the ribs round tubes, not flat bands; the trunk's back corners (an ellipse
is rounder than a back); he lies on his back only; the bones' thresholds are still the cut's (J), the bending
references documented beside them, not used by a blunt force model; the views' organs faint at a distance.

## Phase DR — A climbing gym in the city, with its people and its bar

(Branch `climbGym`; TODO "Next" item 14, the user's request of 2026-12-03: *a climbing gym in the city … it
replaces the Crag showcase as a scene of its own*.) The details: [docs/engine/world-and-places.md "The climbing
gym"](../../engine/world-and-places.md#the-climbing-gym-the-port-city-plan3-dr) and [docs/engine/people-and-ai.md
"The climbing gym's people"](../../engine/people-and-ai.md#the-climbing-gyms-people-members-belayers-the-bar-simclimbgymjs-plan3-dr).

**The gym** ([models/climbGym.js](../../../src/models/climbGym.js)): a building on the Port city's main avenue (the
car park's south end; its bays under it left out, its footprint a block for the people on foot), 44 × 30 × 14 m,
its glass front lit and its name over the door (BLOC & ROPE); its inside a place of its own (`climbGym`, 0.3 m
voxels), in by its door. Along its back wall the walls to climb: bouldering (a slab, a vertical wall, a 25°
overhang, a 45° cave, a competition wall with volumes) over 0.35 m crash mats, and 12.5 m rope walls (auto-belays,
top ropes, lead on a 16° overhang with quickdraws); a training area (hangboards, a campus board, a system board), the
warm-up mats, benches, chalk buckets, the changing rooms, the desk, the bar and café by the windows, the city beyond
the glass. `?scenario=crag` is now an alias to the gym on a busy evening (its camera from the lobby, walking in by the
door; `?scenario=climbGym` too); the natural crag kept as data for the climbing tests (`CRAG_ROCKS`).

**The walls** ([models/climbRock.js](../../../src/models/climbRock.js) `surface: 'gym'`): plywood, set with routes, each
its colour and grade (Font on the boulders, French on the ropes), its holds by its grade and the wall's steepness,
foot chips, marked starts, a top jug; volumes (`relief` type `volume`); each hold carries its route and a climber
keeps to his colour (ai/climbAI.js `allowsOf`, ai/climbPlan.js); not topped out (`'topHold'`: dropped to the mats or
lowered off, ai/climbAI.js `lowerOff`). Drawn ([render/climbGymWall.js](../../../src/render/climbGymWall.js)) as painted
plywood with its T-nut grid, coloured resin holds by kind (instanced) chalked on their tops, tape by the starts,
anchors, quickdraws, auto-belays; the ropes as tubes (through the quickdraws he has clipped on lead, idle top ropes
hanging).

**Its people** ([sim/climbGym.js](../../../src/sim/climbGym.js)): members from the street (each his own look, street
clothes then climbing clothes and shoes, a chalk bag, a harness for the ropes), the desk, the changing room, the
warm-up, then a session: boulder problems (chalk up, read the route at its foot, climb it on its colour by the
technique rules, drop to the mats or fall onto them when it is near his limit), roped pairs (tie in, the partner
check, lead with the clips, the fall from the last clip caught, lowered off, swap), auto-belays, hangboard and
campus sets, rests on the benches watching and chatting (the story's dialogue); then the bar; then change and leave.
Numbers by the hour (closed at night, packed evenings), at most 22 × the quality's crowd scale. **The bar**: queue,
order, pay at the reader, the bartender making it (the espresso machine, the tap, the fridge), the pick-up end, a
table, drunk, the empties collected on a tray and washed. New clips: stretch, chalkUp, tieIn, belay, hang, campus,
shakeOut, payCard, carryDrink, makeCoffee. **Its sound**: the hall's voices by how full it is, music from its
speakers, the thud on the mats, a quickdraw's clip, the coffee machine, the tap (audio/sound.js, walk/walk.js).

**Drawn** ([render/climbGym.js](../../../src/render/climbGym.js)): the hall (floors, walls, the glass front, trusses,
ducts, LED high-bays and a few real lights by the quality), the mats, the rooms, the training area, the bar and its
machines, tables and chairs, the avenue and the buildings over it; the drinks where they are, the people's gear
near the camera, chalk dust puffed from the bags and the climbers' hands.

**Cost** (node, warm, the gym full: 22 people, ~5–6 on the walls): the place's step 7.3 ms empty (its grid 0.3 m: at 0.25 m it was
24.8), full a median 14 ms, a mean 24 ms a 0.2 s step — the climbs ~14 ms (a climber's step a median 0.86 ms; the long
ones his route read again, in a worker in the browser), the rest of the people and the bar ~0.3 ms. In the browser
(headless GPU Chrome, medium) the gym's step 2.6–3.2 ms on average, a frame a median 34 ms, p95 64 (no baseline). Bounded:
at most 22 people × crowdNear, one climber a route, the far climbers stepped every 2nd or 3rd step (`climbLod`), the gear
within 22 m.

**Tests:** test/climbGym.test.js (6: the gym in the city and its door, the crag link; the walls' routes, colours, grades,
volumes, each startable on its colour; the hours; members from the street through the desk, the changing room, the warm-up,
climbs, the ropes, to leaving, at most the cap; the bar end to end; the drawing). Passing: climbGym, portCity, help,
showcaseHost, scenes, sceneFiles, sceneLook, overhang (on `CRAG_ROCKS`), climber, climbAI, climbRock, climbTech, climb,
rockClimb, feast, villageTavern, crowdPaths, crowdAvoid, cityLife, cityBuildings, sculptedArchetypes, animations.
`node scripts/scenes.mjs check`: all 89 files match (crag.scene.json a variant of the Port city now, climbGym.scene.json new).

**Seen in the browser** (headless GPU Chrome, medium; %TEMP%/claude/climbGym-work/shots/): `a1-street` (the gym from across
the avenue: its cladding, the lit glass front, BLOC & ROPE over the door), `a1-hall`, `a2-hall` (the bouldering hall
busy from the lobby: the slab, the vertical wall, the overhang, the cave, the comp wall and its volumes, the mats, the
system board), `a1-ropes` (the rope walls: two on top ropes and their belayers, one leading), `a1-lead`, `a1-lead-close`
(a lead climber, the rope through his quickdraws down to his belayer; his chalk bag), `a2-boulder0` (a boulderer on the
orange route, chalk puffing from his bag; another chalking up), `a1-bar`, `a2-bar` (the queue at the counter, the
menu board, the tap, the fridge), `a1-cafe` (tables by the windows, the avenue beyond), `a1-train` (the training
frame), `a3-seq-000…232` (one member followed through his visit: along the street, checking in, changing, walking to the warm-up, warming up, to a route, chalking up, reading it, climbing it, the top hold, landed on the mats, a rest on a bench, the queue at the bar, ordering, waiting, carrying his flat white to a table, drinking, changing again, out along the street). First load ~4 min (the shaders compiling, headless), then ~40 s.

**Left:** the chalk bag and the harness are drawn at the hips, not cloth on the figure (no harness garment yet); the
holds are resin shapes by kind, not scanned holds; the outside of the gym in the city has no people walking to and from it
(the members appear on the street of its own place); the city through the windows is a backdrop (the city's own buildings
are not drawn from inside); a few real lights; the system board's climbers and the comp wall's volumes not seen close; the
lead climber's rope runs straight between the clips (no slack, no drag); a member's stay (7–17 min) means few leave in the
first minutes; the gym keeps its own evening clock (not the world's time); the receptionist only talks or idles; in one frame of the sequence a climber still showed his street trousers (the cloth of a changed look not always redrawn: not checked further).

## Phase DS — Leftovers of DI–DQ

(Branch `leftovers`; the user's request of 2026-12-03: the built features' leftovers, docs/TODO.md "What the
built features have left" and "Known problems", the phases' "Left" notes. Captures:
%TEMP%/claude/leftovers-work/shots.)

- **Hail (DM).** The blue-grey sheets round the hailstorm's cars after a minute: the rain on a parked car's
  hidden voxels (its shaped body drawn over them) could not soak in and ran off into the floor water of its
  column at that voxel's height (sim/simulation.js groundRunoff → render/puddles.js: a glossy square of water a
  column), squares at the box car's roof, bonnet and boot heights, out round the shaped body (not raycast: the
  instanced squares; found by hiding the view's groups one by one). What is drawn by its own mesh now sheds the
  rain onto the ground under it, and the rain water's field lies on the ground under it
  ([sim/rainPuddles.js](../../../src/sim/rainPuddles.js) layout, also before the cars' set is made). Seen in the
  browser at 76 s: none (`h8-cars`). The tempered panes break too: the rear window when a stone lands on its
  band of the roof's plan, a side window where a stone slanted by the wind (a metre down: the wind over its
  terminal speed) meets the side under the roof's edge ([sim/crashGlass.js](../../../src/sim/crashGlass.js)
  hailOnTempered: from ~15 J, a golf ball's ~24 J now and then, a tennis ball's often); they burst whole into
  cubes as in a crash, the rear pane cut out of the drawn glass (render/cars.js; `h8-cars-rear`).
- **Your shard (DM).** G with a shard in your hand cuts with it as the agents' knife ([walk/walk.js](../../../src/walk/walk.js)
  shardStrike → sim/glassHurt.js shardStab: the cut by its edge, a snap on a bone or a plate, your palm cut
  bare-handed). Held out round a corner (Z / X) it is a real mirror ([render/shardMirror.js](../../../src/render/shardMirror.js):
  three's Reflector on a sliver the size of the one you picked up, at arm's length out and ahead, low, in your
  view, tilted so a ray from your eye goes on ahead past the corner; its texels the tier's mirrors'); your head
  stays a hand's breadth out, in cover (`r4-shard-*`). The glass gallery's sun patches and beams seen again
  (`l2-shard-0`, `r4-shard-1`): the patches crisp, the beams faint in its dust.
- **Films (DO).** A place script's walks go round what is in the way: each leg planned with the AI's paths
  (ai/enemies.js EnemyAI.path), straight only where none is found ([cinema/scriptPlayer.js](../../../src/cinema/scriptPlayer.js)
  route). Edit world's playhead previews the script (cinema/director.js previewScript: a ScriptPlayer with
  preview on: the cast put and walked to where they are at the playhead, the world still; no rounds, blasts,
  spawns, weather or hooks; rewound when the playhead goes back; put back when the sequence is left). The film
  pane edits a film's shots ([editor/filmPane.js](../../../src/editor/filmPane.js): picked, its form (its time or
  the mark it is cut on, key, name, camera, where it stands and what it looks at, lens, look lag); 📷 From
  view; a beat's ＋ Shot from view; 🗑). officeJump's upstairs beat ("the blows"): Hawk one died at 7.6 s under
  "falling masonry" (22 kJ): the guard's rounds into the corridor wall set off sim/collapse.js loadCheck, which
  took the whole office building (its slabs, brick, plaster, glass…) as made of the first voxel it met: its
  walls' rows "crushed" under the slabs. Each row now bears by its own voxels' strength and weighs by their own
  density, each voxel spans by its own stuff; officeJump passes (8/8), and a three-storey building of many
  stuffs is not crushed by a look (test/destruction.test.js).
- **Climbing (DP).** A squad's man reads his route at the foot of his lane (ai/squad.js climbFrom → ai/climbAI.js
  readRoute, kept on the rock, at most SQUAD_READ 8 s, looking up the lane) and climbs it as planned. Your own
  climb ([walk/rockClimb.js](../../../src/walk/rockClimb.js)) reads your route from where you get on: shown with
  🧗 Routes (render/climbRoute.js world.playerClimbPlan, no ghosts of you), W goes up it move by move (its limb,
  hold and grip); a move of your own off it, a dyno or a planned stance that does not hold you: read again
  from where you are; each hand on its hold's grip (ai/climbTech.js gripFor). The route view seen in the
  browser (`r4-route0`, `r4-route1`): the ghosts and numbers along it, no climber left waiting at the foot.
- **Snow (DK).** Fresh snow's albedo the visible's ~0.86–0.92 (render/snow.js; 0.93–0.98 clipped flat under a
  high sun), its relief faded scale by scale with its size in pixels (the drifts' 3 m swell kept far off); the
  frozen ground under a terrain's snow frost-grey grit (models/terrain.js), not dark loam.
- **Older looks (DJ).** The carrier deck's markings are a decal ([render/props.js](../../../src/render/props.js)
  deckMarks: the lines, the foul line, the spots' rings on a canvas at 16 px a metre, mipmapped, anisotropic,
  a cutout drawn with the deck), the deck's voxels under them its grey: crisp from the overview and close
  (`r5-carrier-1`, `r5-carrier-2`).

**Left:** far snow under a high sun still reads bright and smooth from 90 m (skyValley, `l-a-skyValley-0`:
the view's exposure, not the snow's); the snow's border with the grass in column steps and the slits where the
ground steps more than two voxels not done; the winter yard's "dark brown shadows" at sunrise are the bare
ground under the parked cars (sim/snow.js shelters it: no snow fell there), left as it is; the causeway's square
foam, the range's grass grid (not seen in `l-a-armourRange-*`) and the shore's straight edge in a backwash frame
and coarse swash far off (DL) not reached; the wet boat (DI): not reached: a drying-front gate (the char front
held at the wood still wetter than as built) was tried but in the test's 100 s no plank burns through its
skin (5 % of its fuel), the spread is the skins' drying (3 × the energy wet), and the wet fire stays at ~0.37
of the dry's burning voxels (0.25 of its heat): not changed; the shard's image small at arm's length (as a real
one is).

## Phase DT — One engine: ground marks and dust volumes shared by every scene

(Branch `groundDust`; TODO "One engine for all scenes", the motocross, armourRange and arena/dojoYard
reports of 2026-12-03.) The ground's marks and the dust off it were done one way in one scene and another
way in the next: ruts as round decals per 10 cm cell (cars, the SUV, bikes and the tank alike: the tank's
tracks two strips like a bike's), footprints only in mud (a sprite), the arena's men leaving streaked
"trail" decals, dust as up to 600 point sprites, a dry wheel's roost the same points as mud spray. The
audit and the two modules: [docs/engine/performance-and-rendering.md "One engine: the ground's marks and
the dust off it"](../../engine/performance-and-rendering.md#one-engine-the-grounds-marks-and-the-dust-off-it-plan3-dt).

**Done:**
- **One field of marks** (sim/groundMarks.js): 5 cm cells in 3.2 m tiles where something marked the
  ground, kept with the world (height off the ground, water, crush, dust, kind); `stampStrip` (a wheel's
  or a track's patch: pressed to its sinkage, deeper each pass, dug by spin, the pushed soil in berms,
  more to one side in a turn; a tread's pattern: grousers, knobs, chevrons, ribs; braking bumps),
  `footfall` (prints by weight, sole, gait, scuffs; hooves and paws), `stampBody`, `addClod`, `addDust`;
  `stepMarks` weathers it (rain in the ruts, the wind smoothing dry sand, mud prints filling, grass rising).
  sim/groundContact.js reads and writes it for every vehicle (a tank's track pressed whole, its pivot
  turns tearing the ground; a bike one line); men, you and the bigger animals walk it; a thrown man's
  landing dents it.
- **Drawn as relief** (render/groundMarks.js): the tiles near the eye as textures on patches draped on
  the drawn ground, the relief lit per pixel with its sun shadow, damp ruts, loose berms, crushed or torn
  grass, standing water, dust, multiplied into the ground's own texture; prints with their soles' shapes
  worked out in the shader. By tier (MARKS_TIERS).
- **One dust volume** (sim/groundDust.js, render/groundDust.js): a box of cells round the eye (by tier),
  advected by the air (airAt), settling, mixing, laid on the marked ground; wheels, a roost, a blast on
  dry ground, a runner on dry sand raise it; drawn as depth-tested slices, its self-shadow marched
  towards the sun, wisps, forward scattering. Roost clods and stones as debris landing as lumps; wet
  ground throws mud spray instead. sim/senses.js reads it (a man in a plume coughs).

**Costs:** Node (the laptop, profiled and timed): the marks' presses and lookups ~0.4 % of a motocross step (three
bikes) and ~2 % of an armourRange step (the two tanks' whole tracks pressed each frame they move); their
weathering under 0.3 %. The dust's step over its live part (a 20 m plume, `bench`): lowest 1.8 ms × 5 a
second, low 1.7 ms × 6, medium 2.2 ms × 8, high 4.3 ms × 10, ultra 6.5 ms × 12 (9, 10, 18, 43, 78 ms a
second); nothing while no dust is up (no box is made until dust is first raised). The renderers' CPU in
node (motocross at high, three bikes, 25 s): the marks 0.4 ms a frame on average (12 ms the frame a
batch of new tiles is draped), the dust's upload and sun march 0.8 ms.

Headless GPU Chrome on the laptop at high (frames 100–180 ms there whatever is drawn; the load 3–5 min):
motocross 100–115 ms a frame after against 150 ms before, armourRange 133 against 133, suvTrack 183 after
(noise-bound: no slower). Measured in the page: the marks' renderer 1.9–2.9 ms of CPU a frame (100–160
tiles drawn, at most 3 texture uploads), the dust's 2.0–2.7 ms (32 slices), the dust's step 2–8 ms (10 a
second at high). The first round drew 52 slices with a hashed 3D noise per pixel and uploaded 8 tiles a
frame: the page crawled (a capture that never got past its first scene); now a 32³ noise texture, 32
slices, 3 uploads.

**Captures** (headless GPU Chrome, `%TEMP%/claude/groundDust-work/shots`): before1-motocross-*, before1-armourRange-* (pale decal strips, sprite dust) against after3/after5-motocross-* (dark pressed ruts in the ground's own texture, the knobs' lines, the dust a lit volume), after4-armourRange-* (the tank's track a band of torn soil round its lap on the turf), after4-suvTrack-* (two pairs of ruts, the dust drifting off), after1/after3-arena-feet (prints under the blades: on turf they show as the fur laid flat).

**Left:** the dust round a slow or spinning bike reads as a puff more than a trailing plume; the ground's silhouette is not displaced (relief in the shading and the sun's shadow only); dust
laid only where the field has tiles; `SandHaze`, the wind hose's dust, the tank's muzzle and impact puffs
and the bullets' dust puffs are still their own (render/sand.js, render/stirrers.js, render/tankFx.js,
render/impactFx.js); snow keeps its own field (render/snow.js); a dust plume does not shadow the ground.

## Phase DU — One engine: water

(Branch `oneWater`; docs/TODO.md "One engine for all scenes", the armour range's pond, item 15's "Falling into
water", the DL leftovers.) The audit of the dozen water pieces and the shared system are in
[docs/engine/weather-sky-water.md](../../engine/weather-sky-water.md) "One engine: the water".

- **One water model** ([sim/waterBody.js](../../../src/sim/waterBody.js) `waterBody`): the sea, a lake, a pond, a
  river, a puddle, the rain's sheet and a spill on a floor told apart by size, depth and flow on one code path; a
  vehicle's or a boat's own voxels seen through. The wave field (sim/waterWake.js `waterDepthAt`) now asks it.
- **The armour range's pond**: the field read it through `seaAt`, which stopped at the tank's top voxel, so the
  tank never was "in the water": now its bow wave (0.19 m in node), wake, track sheets and crowns, as any vehicle
  in a ford. The inland sheet (render/waterSurface.js) in quarters of a 1 m voxel (the waves a real height), its
  outline rounded off the voxels' steps (the columns' coverage, cut at a half), a hull standing in it no hole
  (and past the air a vehicle has just left: the column's top not yet lowered); the pond's bank above the water
  its own ground, the mud only at the water (models/terrain.js: a mud ring in metre squares up the whole hollow).
- **Falling into water** (`intoWater`, `startPlunge`, `stepPlunge`, `plungeStep`): the splash and crown by speed
  and size (sim/cetaceans.js `splashAt`), the cavity pressed into the wave field (its rings on every water),
  spray, the air taken down; down by momentum against the drag, back up by Archimedes (a man's body, lungs,
  clothes and kit: in armour to the bed, in a vest high). A thrown man over deep water plunges instead of landing
  on its bed (sim/thrown.js); you, off a height, fall through the air and go in (walk/walk.js); a ragdoll's limbs
  and the shared physics world's bodies get Archimedes and splash going in (physics/forces.js `onEnter`).
- **Bubbles** (render/bubbles.js): rising by size (Clift, Grace & Weber), growing (Boyle), wobbling, the big caps
  breaking up, carried by the current, seen through the refraction, bursting in foam; a scuba diver's breath out.
- **The DL leftovers**: the swash's run-down cut at its ragged front (it was cut only above −0.2 m: a straight
  edge along that contour in a backwash frame); the swash's ground ramped across the waterline (land and water
  smoothed together: the front filled the sand in the waterline's squares); the water's noise without `sin`
  (sin of a large argument loses its digits on the GPU: the foam in squares far out, the causeway's "square
  foam", the swash's lace).

**Costs** (node, the laptop): `waterBody` 0.3 µs a call; the wave field's layout (160², every 4 s or 6 m)
8.8 ms; the field live round the wading tank ~0.8 ms a step on average over its run (nothing before: it never
saw the pond); 800 bubbles 0.47 ms a step (none: nothing). The inland sheet's build (only when the water's
voxels change): armourRange 1.8 → 3.9 ms (252 → 2225 vertices), shakeLand 3.5 → 7.6, rainyYard 4.4 → 4.8,
riverBank 15 → 23 ms. Headless GPU Chrome on the laptop at medium (noise-bound, 50-130 ms a frame whatever is drawn): armourRange with the pond in view 126.6 ms median before, 66.6 after (the tank wading, its waves and splashes now drawn); shakeLand 72.2 before, 66.6 after; seaSpray 71.6 before, 66.6 after; dunes 83.4 after; riverBank and rainyYard 50 after: no slower. (High drew ~1 frame a second on the laptop before as after: not measurable.)

**Tests:** test/oneWater.test.js (the kinds, the tank in the pond, Archimedes, a 5 m fall, the cavity and the
bubbles, a physics world's blocks, a thrown man, a fall through the air, the inland sheet, a diver's breath);
test/sceneLook.test.js (the edge's new aIWE). Run one file at a time, green: waterWake, wading, water, waterLook, waterOptics, bloodWater, rainPuddles, puddleWaves, runoff, seaState, swash, shores, hullSpray, waveSpray, sprayFoam, dive, physics, physicsExtras, rigid, throws, bodyRagdoll, waterShy, waterConservation, waterfall, armourRange, qualityTiers, terrain, terrainMode, terrainTakeover, openWater, shake, mud, sceneLook, scenes, sceneFiles; buoyancy (9 an islet boat's keel) and seaDrawn (1, 2) fail as they did before.

**Captures** (`%TEMP%/claude/oneWater-work/shots`): before1-*, before2-* (armourRange, shakeLand), before3-* (dunes, seaSpray: the base, served from the main checkout) against after1b-armourRange-* (the tank wading: bow wave, spray, crowns; the pond round), after2-dunes-*, after2-seaSpray-view (the foam no longer in squares), after3-*, after5-riverBank-throw* (a man thrown into the stream).

**Left:** the other water lookups (seaLife `waterColumn`, cetaceans `seaAt`, shake `waterAt`, stirrers
`waterSurfaceAt`, physics `waterLevelOfWorld`, walk `waterAt`) to move onto `waterBody`; the wading and the
cetaceans' rings beside the wave field; render/puddles.js (spills) not the shared surface; the swash a little
coarse at grazing views far off (the sea's mesh); wet clothes hanging heavy; a diver's breathing by rate,
effort and depth. A plunge seen in the browser only in node tests (no scene has a man by deep water to throw; riverBank's stream, 0.75 m, splashes as he lands on its bed). Some square patches of water by the wading tank (the voxels' water it moved) left.

## Phase DV — One engine: vehicles, crashes and debris

(Branch `oneVehicles`; TODO "One engine for all scenes", the winterRoad and armourRange reports of
2026-12-03.) Vehicles behaved differently scene by scene: a car on the rigid-body core and the SUV, a
tank or a bike (their own models) never met; what a vehicle broke depended on who rammed it (a car's
three spheres by a clamped "force", the tank's spheres across its bow, its own crushed car's voxels
too); damage between cars took no account of their masses. The audit, the shared path and the fixes:
[docs/engine/vehicles.md "One vehicle physics path"](../../engine/vehicles.md#one-vehicle-physics-path-plan3-dv).

**Done:**
- **One collision**: every pair across the two paths through the own models' box test and impulse
  (sim/cars.js `collideCars` with a pair filter after both have stepped; a core car's share to its body
  through `adoptWrites`); a tank driving onto a car leaves it to its crushing rules (`ridden`).
- **One damage between vehicles** (`vehiclesMet`, the core's contacts and the boxes alike): by the Δv
  each felt, the lighter the more (as the wall crash that stops it as hard); the crush, glass, parts and
  people from `crashWatch` as before.
- **One ram into structures** (sim/crush.js `ramStructure`, from every vehicle's `hitSomething` and the
  tank's `tankCrush`): the structure's share of the energy breaks out the face it presses with by each
  voxel's strength (`RAM_WORK`, `RAM_SHARE`), the rest cracks; rigid lumps of up to four voxels (bricks,
  blocks) thrown on clear of their cells, their dust into the shared volume, the load check marked
  (`markDamaged`, sim/collapseMarks.js) so what they held sags and falls. The tank's bending rule stays
  the limit (blocked or not); the work done slows it (F = E / (u dt)); it climbs only what is lower than
  `CLIMB` (1.1 m), the ground or a heap of rubble (landed debris marked `F_BROKEN`), no steeper than
  ~37° for the way it went; what lies on a vehicle is no one's ground (`voxelGround`).
- **winterRoad**: the exhaust's plume strung along the pipe's way in a slow frame (the "explosion at the
  rear": one dense white ball a frame), fainter; the core car's wheels drawn where its tyres meet the
  ground (`wheelLift`: they went into the road as the chassis dipped on its springs); the parapet's end
  breaks at 11 m/s.
- **armourRange**: the crushed car's steering wheel down with its roof (it hung over the flattened
  body); the wall's pieces clear their cells (on the 1 m grid they fell back into them: gone while they
  flew, back when they landed); burnt grass leaves a film of ash at its own mass that cools with its
  surface (a full cell of ash held 1000 °C for days, drawn as lava); the tank's crew under armour is not
  hit by the bricks; a furnished brick house on the tank's lap that it drives through (slowed to a crawl,
  its walls broken out, the roof down, riding over the rubble).
- **Tests**: test/oneVehicles.test.js (two cars head on, a car into an SUV, a car into a parapet, the
  wheels on the road braking, a car crushed under a tank and a wall that stays broken, a tank through a
  light house and stopped by a heavy one).

**Costs:** Node (the laptop, `%TEMP%/claude/oneVehicles-work/bench.mjs`, the whole step at 1/30 s): winterPass
56–70 ms a step before and 60–77 after across runs (the machine's noise is ±5 ms; the vehicles'
own code in a CPU profile, 20 s of it: cars.js, carCore, groundContact, the physics world and the
voxel collider 790 ms before, 915 after, +0.2 ms a step, most of it `voxelGround`'s look at what a
ground voxel lies on); armourRange 23.7 ms a step before, 21.8 after (with the house). The
cross-path collision is a box test per pair across the paths, only when a scene has both kinds;
`ramStructure` runs only at an impact or a tank's push (a sphere's voxels sorted: well under a
millisecond for a car's ram on the 0.25 m grid, a tank's tick on the 1 m grid).

**Captures** (headless GPU Chrome at high, `%TEMP%/claude/oneVehicles-work/shots`; frames 100–270 ms
there whatever is drawn, the loads 3–4 min): before-wp-red-rear, before-wp-van-rear,
before-wp-truck-rear, before-wp-red-side (a white ball behind every car, a frame's puffs) against
after-wp-* (a thin trail); after3-headOn2-* (the red car, 1.4 t, and the box van, 2.2 t, at 10 m/s
each: the car thrown back at 4.5 m/s, crushed 0.54 m, its windscreen crazed, parts and fluids on the
road, steam; the van 0.32 m); before-pp-* and after3-parapet2-* (at 4.5 m/s nothing came off; at
8.5 m/s the end of the parapet breaks, chips flying); before-ar-car-crushed against
after-ar-car-crushed (the steering wheel no longer over the flattened car); before-ar-far-60 (the
crater ringed with glowing "lava" veins) against after-ar-far (dark ash); after-ar-house-in,
-through, -after (the tank into the brick house, on its rubble, the ruin with the bricks round it);
before-suv-wall-* and after-suv-wall-* (the SUV's crash at 26.6 and 26.7 s, crush 0.69 and 0.70,
damage 0.37 both: unchanged).

**Left:** a crushed car's core chassis keeps its full height (a car driving into it meets a 1.45 m
box) and its hidden voxels are not flattened with its drawn body; a tank still crushes a car by its
rule (the roof against `CAR_ROOF` × the car's weight), not from contact forces, and does not crush
another tank or a boat; each kind keeps its own ground model (the core's springs, the SUV's wheels,
the tracks, a bike's two wheels) over the one `env.ground`; the own models meet the core cars as
boxes (no rolling over each other, no yaw from an off-centre hit beyond the box impulse's); a boat
on land does not meet a car; the house on the range's 1 m grid is coarse (its 0.15 m slab a 1 m step
the tank rides up; timber breaks out as voxels, not splinters); the tank field (tankDuel) has no
building yet; the exhaust's plume at a few frames a second is still a trail of soft sprites.

## Phase DW — The spell hall

(Branch `spellHall`; docs/TODO.md Next, item 24, the user's request of 2026-12-03: a spell hall, a magician
casting every spell of the skill tree, to inspect each one's look and behaviour.) In docs/engine/people-and-ai.md,
[Magic and telekinesis](../../engine/people-and-ai.md#magic-and-telekinesis-aimagicjs-aitelekinesisjs) (the spell hall).

- **The scene** `spellHall` (src/spellHall/spellHallScene.js): a courtyard under an open autumn sky, 36 × 26 m at
  0.25 m voxels: walls of stone, brick, wood and steel along its north side, a small stone house with its plank
  door, a pond 1 m deep (the shared water: sim/waterBody.js; a man thrown in splashes), three straw training dummies
  (models/trainingDummy.js: an oak post, straw in sacking, they burn), three brutes, the magician's two apprentices,
  a dog, a smoking brazier, a wood pile, two trees, a chair, a side table, a vase and a pot (rigid bodies to lift).
  The magician has no tree of his own (every act: every spell, one added later too).
- **The film from the tree** (src/spellHall/spellFilm.js): a film script (PLAN3 DO data: beats, cues, shots, its
  code as named hooks) made when it plays from ai/skills.js's Magic branch, one beat per node in the tree's order
  (24 today, about 5½ minutes): the hall put back (its enter), a caption with the spell, its node id, its tier and
  what it needs, the spell's setup, the cast, a second act, time to watch it work and end; its camera over his
  shoulder at the target, then on it (the weather: the court and the sky, then the hall in it). A film saved with
  the scene keeps its beats and gets the beats of nodes added since (`spellFilm(saved)`). main.js plays it as the
  office raid is played (src/intro/introPlayer.js, `isFilm`), keeping it on the scene for 🎬 Movie › 🗂 Film pane:
  one beat per spell, a click plays from it; `&beat=spell:<node>` too.
- **A rule per spell** (src/spellHall/spellRules.js): its target (a point and a circle, PLAN3 DF; `self`; a way;
  the hour), telekinesis' hold and throw, its setup (`overcast`, `zoneFirst`, `walkBrutes`, `circleApprentices`),
  a second act (`throw`, `toss`), when, how long to watch (a zone: its life at his skill, 0.3 of the branch: about
  10 s), how it is filmed. A spell with no rule (one added later) is cast at the brutes and watched 10 s.
- **The hall put back** (src/spellHall/hallReset.js): a snapshot when the film first takes the hall, restored before
  each spell: the weather settings (a key a spell added since: 0), the spells under way, their gravity, time and
  weather zones, areas, fx, bolts, gust stirrers, the unseen, the ward's canisters; the voxels that were solid (each
  per-voxel array at those cells, where any changed: the burnt straw back), a voxel solid since cleared; the air and
  the columns whole; the rigid bodies' poses and speeds, a piece broken since whole again (its body back, its shards
  and a queued break gone), bodies made since removed; the men (where they stood, whole, not thrown, held, afloat,
  pinned, on fire or unseen) and the dog.
- **The director** (src/spellHall/spellDirector.js `SpellDirector`): the office raid's (the cast by name, put and
  walked, the beats, the shots, jump and playTo), with the hall's cast adopted (all of them on your side: Esc hands
  the hall to you, a peaceful walk), the men a zone has left to it (afloat, pinned; the brutes loose), a man walked
  at his time's rate (a slow zone slows him, a haste quickens him). The magic AI leaves a film's man alone
  (ai/magicAI.js).
- **Fixed on the way:** a man the gravity push threw along the ground glided on a hand's breadth over it for good
  (sim/zoneBodies.js: his landing wanted him within 4 cm of the floor, the move's bump held him at 5 cm), out of the
  place; now he lands as the zone ends.

**Tests:** test/spellHall.test.js (the scene and its targets; the film from the tree: a beat per node, its caption,
its cast, its hooks, a node added later joins, a saved film kept; the whole film played headless: every node's cast
event fires in its own beat, each did its work (a dummy alight, the blink, three unseen, a dispel, every zone came
and went, pinned, afloat, rain, hail); the hall put back as each beat begins: nothing burning, the weather, no zone,
the men on their marks, the chair where it stood, the burnt straw back; a beat jumped to stands on its own). Run one
file at a time, green: spellHall, magic, zoneMagic, gravityZones, timeZones, bodyCombat, filmScript, cinema, help,
showcaseHost, scenes, sceneFiles. `node scripts/scenes.mjs check`: all 90 match.

**Seen in the browser** (headless GPU Chrome, medium; `%TEMP%/claude/spellHall-work/shots/s4-NN-<spell>-a|b.png`, two
frames a spell, jumped to with fire.intro.jump): works — gust (the brazier's smoke blown), telekinesis (the chair in
flight at the wooden wall), blink, invisibility (the three gone), telekinesis on people (the brute into the pond), the
storm wind, fog, a grey sky cleared, rain, hail, dusk, dispel (the pinned brutes freed), weightless, light, heavy (flat
on the ground), lift (three men in the air), well, slow, haste, stasis (the zone round the tossed things). Looks wrong
(listed in docs/TODO.md item 24): the fire bolt's burning straw an overexposed white ball; the ward's mist an
overexposed white mass; the snow a noisy white veil on the ground with few flakes; push hardly moves a man at its edge
and stops him dead when he lands; the robed figures low-poly stand-ins and everyone drawn with a rifle though unarmed.
Found in node: an invisibility circle past 2.5 m costs more than a full focus.

**Left:** the looks above; the film plays on behind the loading screen (it starts with the page: a capture jumps
to its beats); the maple on the court's east side stands bare (its autumn: a greener tree would show the wind); a spell added later is cast at the brutes
until it gets a rule (spellRules.js).

## Phase DX — One engine: bodies that collide, sound that belongs to its scene

(Branch `bodiesSound`; TODO "One engine for all scenes" and "arena and dojoYard (user, 2026-12-03)": the
bodies passing through each other, the sound left playing, the wrong sounds and the silent swords.) The
bodies were kept apart three ways or not at all: the guards by `separate` in ai/enemies.js (a fixed
1.2 m/s nudge, the squads' men skipped, so the arena's knights, samurai and kung-fu fighters walked
into each other), the city's agents by their own pass (src/city/crowd.js `avoidCrowd`), the player
by nothing (he walked through everyone); the steering round others only in the city. The sound had no
owner: the walk-through's SoundScape stopped with the walk, but the radio's context and the speech
(the squads' shouts and radio voices, spoken by the browser and queued) went on into the next scene;
nothing held it when the page was hidden or the showcase paused it. And in the arena the knights
shouted a fire team's drill ("Moving!", "Covering!") and called on the radio ("Alpha, no response"):
`periodMan` read their outfit, which the archetypes do not set on the man; the walk-through gave you a
firefighter's breathing set there; the swords made a stock steel-on-flesh knock, no swing, no clash.
The audit, the shared step and the owner: [docs/engine/people-and-ai.md "Solid bodies"](../../engine/people-and-ai.md#solid-bodies-one-step-for-every-body-simbodiesjs-plan3-dx)
and [docs/engine/physics-and-sound.md "The scene's sound"](../../engine/physics-and-sound.md#the-scenes-sound-one-owner-its-ambience-from-what-is-in-it-the-blades-plan3-dx).

**Done:**
- **One body step** (sim/bodies.js `stepBodies`, after the AI, the squads, the dogs and the animals
  have moved): every man of `w.enemies` (guards, squads, civilians, the climbing gym's people, the
  feast's), the player (walk/walk.js gives `ai.player` its velocity, mass and `moveBy`), the dogs and
  the animals big enough to be in the way, each a disc with a mass (`manBody`: shoulders 0.27 m, a
  shield +0.13, the kit and armour's kilograms); the overlaps undone by inverse mass, the one driving
  into the other counted heavier by his speed into him (a running man shoves a standing one along),
  never into a wall or off a ledge (the move that is not free goes to the other); one down, seated, at
  his spot or in a routine (`anchor`) is pushed by nobody; meant pairs (a clinch, a sparring pair, a
  man dragging or carrying another, a rider) left close. A hard shove (J = μ·v over `BODIES.stagger`,
  95 N·s) staggers him, over `BODIES.knock` (210 N·s, less braced from behind) knocks him down (the
  melee's knock-down, ai/melee.js `applyMelee`), with the thud (flesh or armour on flesh). A spatial
  hash of 1.2 m, the candidate pairs once, two passes over them: 0.03 ms for 10 bodies, 0.16 ms for 50,
  0.43 ms for 200 packed shoulder to shoulder, 1.6 ms for 500 (Node); in the arena 0.1–0.2 ms a step.
  `enemies.separate` is gone; its state off the world's enumerable keys (a saved game the same).
- **One steering** (`avoidOthers`, the city crowd's velocity obstacles moved here): the city's agents,
  the guards (`ai/enemies.js move`) and the squads' men (`ai/squad.js move`, not in a file) bend off the
  soonest and closest of those near them, all to the same side head on, slower behind one standing in
  the way; the man he goes for (his path's end) is not gone round, so a fight keeps its range (the
  sword's 2 m, the fists'); the city's overlaps through the same kernel (`resolveBodies`), its cars'
  boxes as before.
- **The scene's sound owner** (audio/sceneSound.js `sceneSound`): the SoundScape, the radio's and the
  intro's contexts register with it, each source they start kept till it ends; the speech through it.
  `leave(why)` from main.js `load` (another scene, a restart, Play stopped: the editor's restart) and the
  page's teardown: every source stopped and disconnected, the owned things disposed, the scene's
  contexts closed (the radio's kept, silent), the speech cancelled; `hold`/`release` when the page is
  hidden (visibilitychange) or the showcase pauses the world (`pausePage`). `fire.sceneSound.info()`:
  the audio log.
- **The ambience from what is in the scene** (audio/ambience.js `sceneAmbience`, `sceneKit`): guns,
  radios, engines, period, outdoors, birds, a crowd, read off the world; birds by day outdoors where
  something grows and nothing has fired for 25 s (the forest's songbirds' voices), the murmur of the
  people round you in a street (the feast's chatter voice); the walk-through's kit civilian where every
  man is of a time before radio (no breathing set in the arena, the dojo yard, the docks). `periodMan`
  by the archetype too (the knights, samurai and kung-fu fighters: no radio, their calls in their
  words), `periodShout` (no fire team's drill shouted); a shout not repeated within 5 s nor queued
  behind a voice still waiting.
- **The blades** (audio/blades.js): the swing's whoosh (the Strouhal band f = 0.2·v/d swept with the
  blade's speed, a dipole's power ∝ v⁶: a slow cut a breath, a fast one loud), ai/soldier.js
  `swordFight`/`knifeFight` → the simulation's `swing` → SoundScape `swish`, peaking as it lands; the
  blow by what the edge meets (`targetOf`, `bladeHit` → audio/physics.js `impactSound`: blade on blade
  two steel bars ringing across their width, 260 Hz–2.3 kHz, and the bind's scrape (`bladeScrape`); a
  thrust on a knight's plate a damped clang, on a samurai's lamellar a clack, into a shield a knock,
  into flesh a thud); the impact events carry their shapes, thicknesses and damping
  (`impact(e)` passes them on).

**Tests:** test/bodiesSound.test.js (9: no overlap after 40 passes in a crowd of 60 dropped on 4 m²; a
runner into a standing man pushes him, one shove felt, a wall behind him stops the runner instead;
anchored and meant pairs; armour and shields widen; the steering; the world step on a squad and a
sprint into a man's back knocking him over; a scene's sounds all stopped on leave, held and released;
the arena: no guns, radios or engines, birds, a civilian kit, 25 s of fighting without radio or drill
calls; a sword clash steel on steel with a scrape, plate clangs, flesh thuds, a faster swing louder and
higher, swings and blows in the arena's events). Related files, one at a time: melee 5, swords 4,
squad 11, combat 9, takedown 2, crowdAvoid 3, crowdPaths 2, throws 8, cityLife 9, climbGym 6, animals
17, animalsHerds 22, soundphysics 8, gunSound 4, acoustics 8, pageLife 2, introMovie 7, bodyCombat 11,
squadSkills 3, squadSides 5, dogs 4, feast 7, saveGame 3, archetypes 3, playerView 4, seaSound 2,
smithSound 5, heliSound 9, periodRadio 5: all pass.

**Captures** (headless GPU Chrome at medium, `%TEMP%/claude/bodiesSound-work/shots`; the arena 2–3 min to
load): before-arena-walk, before-arena-fight (the subtitles "Shout: Covering! Moving! Covering!") and
after1-arena-walk, after1-arena-fight ("Man down! Help him!"; the knights shoulder to shoulder, not in
each other); before-dojo, after1-dojo. The audio log (`cap-before.log`, `cap-after1.log`): before, in
the arena the speech queue was "moving!", "covering!", "alpha, no response", "bravo, no response",
… and the SoundScape never sounded a swing; after leaving it for the dojo the speech went on
(`speaking: true` 145 s later, in the climbing gym) and the radio's context ran. After, 24 s by the
fight: 32 swings (`swish`), 58 impacts (24 steel on flesh, 2 steel on steel plate, 1 on lamellar, a
parry with its scrape), footsteps, your own breathing without a mask; leaving the arena: no source
playing, no context open, the speech cancelled (31 utterances), `speaking: false`.

**Left:** the cloth pushed aside by bodies (TODO "Next" item 19's first sub-bullet: a curtain or the
laundry parted by a body) not reached: the laundry is drawn swaying over its voxels, not simulated, so
there is nothing yet for a capsule to push; heavy furniture does not block people (they still walk
through a sofa; light pieces are pushed, sim/furniture.js), their routes do not know it; the bodies are
discs (one capsule seen from above: a man lying down or a horse is one round body, not two); a shove
does not turn a man or throw him as a ragdoll; animals push each other only by their herds' own rules;
the orbit view has no sound of its own (only the speech): the swords are heard walking.

## Phase DY — The spell hall's findings

(Branch `spellFix`; docs/TODO.md Next, item 24's notes: what the spell hall, [DW](#phase-dw--the-spell-hall), showed.)

- **Fire and mist against the scene's light** (render/flames.js, render/smoke.js, render/view.js, render/volume.js):
  the burning dummy was an overexposed white ball ~3 m across and the ward's mist a white mass. One cause: the
  self-lit and the lit-at-a-constant things did not follow the scene's light. A flame's own light is the same at
  noon as at midnight (the view keeps its exposure at 1 by day and opens it at night), and a deep fire's particles
  converge on FLAME_SAT (4) × their colour: white, glowing over the frame; smoke and mist were lit at a fixed 1,
  brighter than a white wall in the sun, over the bloom's knee. Now `sceneWhite(sun, sky)` (a white wall's
  radiance), the flames' gain `flameAdapt` (1 where the scene is as dark as a night: the look as it was; ~0.4 in
  the afternoon sun: orange flames), the fire's glow in the smoke and the volumetric flames by it too, and smoke
  lit as a matt thing (`SMOKE_LIT × sceneWhite`: a sunlit mist a light grey, at night as dark as the night but
  for the fire's glow). And no flame particle wider than 0.4 m (FLAME_MAX_SIZE): on the hall's 0.5 m air grid a
  cell's particle was a metre across; past it more, smaller ones, count × size² kept.
- **Call the snow** (sim/simulation.js, ai/weatherMagic.js, render/snow.js): the veil along the ground was steam:
  at −4 °C over a 16 °C court every wet voxel warmer than the air dried by a rate per voxel (~13 mm of water an
  hour) and the vapour condensed in the cold air. A surface's evaporation is now bounded by what the air carries
  off it (the bulk formula, EVAP_CE × (wind + 0.5) × the vapour at the surface less the air's, per m² of its
  exposed faces): a twentieth. The spell's fall SNOW_FALL 100 mm/h of water (a magic blizzard; it was 6: a few
  flakes and 0.2 mm while watched), at −6 °C; lying snow covers by ~1 cm, half of it at ~4 mm (it wanted ~6 cm: thinner, white specks).
  The hall watches it 10 s longer.
- **Gravity push** (sim/gravity.js, ai/zoneMagic.js, sim/zoneBodies.js): it pulled 25 m/s² at its edge as in its
  middle and its soft edge, inside the circle, faded it out a metre short of the line. Now it falls off as a blast
  spreading (full to PUSH_CORE 0.6 of the circle's radius, then 1/d) and the zone reaches past the circle by half
  its edge. A man coming down out of a zone faster than LAND_ROLL (1.5 m/s) along the ground goes down and rolls
  and slides on as a thrown man (sim/thrown.js), not stopped dead on his feet.
- **Spell circles** (ai/magic.js, walk/walk.js): invisibility costed by area (× (r / r0)², r0 2.5 m, `law: 'area'`);
  every spell's circle capped at what a full focus pays for (`affordR`, `capped`); the wheel says the circle's
  radius, cost, your focus and when it is the widest a full focus pays for.
- **Telekinesis on a man** (ai/telekinesis.js `personHold`): his middle (0.97 m over his feet) on the aim 2.5 m
  out, never with his feet under 1.1 m over the floor he was taken from (it was the bodies' hold, his feet 1.2 m
  under it: aimed at his chest, a hand's breadth off the ground). The hall aims at his chest.
- **The people's weapons and robes** (models/voxelizer.js, models/enemy.js, render/enemies.js `loadoutOf`): a
  guard's loadout was copied into the world only for a squad's man, so every guard (unarmed, an actor, a climber, a
  shotgun's) was drawn and armed with a rifle. Copied now; the figure falls back on his kit's primary. A guard who
  is no soldier with no looks of his own gets his archetype's sculpt (its clothes by patterns), not the plain
  low-poly outfit.
- **The film's start** (src/intro/introPlayer.js): held at its start till the scene is all in (at most 40 s from
  when the loading screen goes: it gives up on the figures after 20 s). The court's maple, bare in autumn: a pine.

**Tests:** test/flameLight.test.js (new), test/magic.test.js (the circles' cap, the man held up), test/spellHall.test.js
(the snow lies and the steam stays low; the push throws the men at its edge, they roll), test/loadout.test.js (a guard's
weapon and the magician's sculpt). Green, one file at a time: spellHall, magic, zoneMagic, gravityZones, timeZones,
bodyCombat, snowLie, snowDrift, edgeSnow, introMovie, introShots, filmScript, furnitureFire, bookfire, boatFire,
pbrLook, qualityTiers, loadout, soldierKit, enemyfigure, scenes, sceneFiles. `node scripts/scenes.mjs check`: all match.

**Seen in the browser** (headless GPU Chrome, medium; before: `%TEMP%/claude/spellFix-work/shots/p1-<spell>-*.png`, after:
`a-<spell>-N.png`, other scenes with the old light and the new: `r-<scene>-old|new.png`): the burning dummy an orange-yellow
flame in its smoke (flameK 0.44 in the afternoon); the ward's mist a light grey; the brute held up with his feet a
metre and more off the court; the push throws all three, the two at the edge 2.5–3 m, the middle one ~20 m, rolling;
no steam veil under the snow (4.4 mm lying, 3.9 kg of steam); everyone bare-handed, the magicians robed by their
sculpt near; grassFire's flames orange under a less blown smoke, foggyForest as it was.

**Left:** past the figures' detail distance (medium: 6 m) a magician is still drawn with the archetype's low-poly
cone of a robe (the cloth by patterns only near: operator/clothFigure.js, LIVE.figDetail), and the film's start
hold ran out (40 s) with the detailed sculpt still pending; the ward's spell-area ring (render/spellAreas.js) is a
white line over the bloom; the snow's new cover (~1 cm) not yet seen in the browser; a flame's core can still
saturate where many overlap in the sun.

## Phase DZ — Engine core: one event queue, separate random streams, per-world IDs

(Branch `simCore`; the [engine audit](../../engine/engine-audit.md)'s #2 and #4 and its stability hazards 1, 2, 5, 6, 7
and 9; docs/TODO.md "Engine stability hazards". The page: [the simulation core](../../engine/sim-core.md).)

- **One event queue, a cursor per consumer** (sim/events.js): `world.events` is an EventList, an Array that numbers
  each event pushed (beside it, not on it) and bounds itself (past 8192 down to 4096). Every consumer reads
  through `cursor(owner, name, { from }).read(w)`, which keeps the last number it saw: a trim, a stage's splice, a
  `length = 0` or a new world never makes it miss or repeat an event. The ~30 consumers moved onto it (the view,
  enemies, flights, shards and smithy renderers; the sound and its heli events, ambience; the walk, car drive,
  flight, subtitles; the story runner, the films' watchers, the cinema script player; the city's life, riot and
  police; the sim's furniture, ice, snow, cups, kraken, castle court, surveillance, time zones, detail patches);
  the HUD's rows through a cursor (it filtered the whole list every update); the dragon and phoenix stages trim
  through `trimEvents`. `w.events.push` stays the way to emit (or `emit(w, e)`).
- **Separate random streams** (sim/rng.js): the simulation draws from its own seeded stream `simRandom()` (sim/,
  ai/, ship/, city/: 328 sites in 53 files), the renderer, the audio and the UI from the browser's Math.random
  (main.js seeds only the simulation's: `seedSim`). A save keeps the stream as before; a test or a replay no longer
  depends on what was drawn between the steps (the frame rate, the tier). Tests' `seedRandom(n)` seeds the stream
  with the same numbers it gave when it was Math.random and gives Math.random a stream of its own; the headless
  films draw both from their one seeded generator (`simSource`), so they play as before. The ~31 local generator
  copies are one line each over rng.js's `mulberry32`, `parkMiller`, `lcg`, `xorshift32`, `lcgOn`, `mulberryOn`
  (the same numbers, checked), with `hash01`. sim/clouds.js `stormCoreNear` (the renderer's lightning) keeps
  Math.random.
- **Ids** (sim/ids.js): the module counters (a ship's men and tasks, ordnance, helicopters, physics bodies and
  shapes, ape and monkey troops, the giant spider, camera rounds, torpedoes, ropes, city agents) are named
  counters saved in a snapshot's meta and moved past the saved ones on a load: a game loaded into a fresh page
  never gives an id it loaded. Module state across scenes: groundEdit's, quake's and voyages' material-indexed
  caches rebuilt when a material is added (they were sized once); climbGym's `CUR` let go after its step.
- **"0 means auto"**: sim/createSimulation.js read a city interior's floors as `(floorTo ?? floors) - floorFrom`,
  0 or fewer with the editor's defaults written in; models/cityBuilding.js `floorBand` is the one rule now. The
  other readers of the ~25 such params were checked (`> 0` or `||`).
- **One meaning per name**: sim/bodyRagdoll.js `stepThrownBodies` (was a second `stepBodies`), sim/groundEdit.js
  `isGroundTop` (was a second `groundTop`).

**Tests:** test/simCore.test.js (new: a cursor across trims, a clear, a splice, a world swap and places left and
come back to; a scene stepped 60 times the same with the render layers and thousands of Math.random draws between
the steps, or Math.random fixed, and another seed another world; the stream saved and restored; the shared
generators give the local copies' numbers; a save loaded into a fresh page gives ids past the loaded ones; the 70
models with a "0 means auto" param the same with their defaults filled in or left out). One file at a time, green:
simCore, story, saveGame, gameLayer, carGate (its stand-in for CarDrive's constructor now starts the radio's cursor),
groundContact, terrainMode, ballistics, carCrash, commandPost, scenes, sceneFiles, smithy, dragon, phoenix,
introMovie, filmScript, frigateWorld, frigateBattle, helicopter, heliBattle, heliSound, physics, rigid, destruction,
combat, animals, dolphins, climbGym, bodiesSound, oneWater, oneVehicles, groundDust, hail, spellHall, officeLook.
Flaky under the machine's load and green run again alone: destruction (its fragments test is unseeded),
frigateBattle (unseeded), introMovie's costs per beat (night 117 ms a step while other agents' Chrome and tests
held the CPU at 100 %; 30 ms alone). officeMovie and officeJump play the whole office film (~18 min under that
load, over the 900 s timeout, at the base too); the film headless plays the same at the base and here (every beat
at the same film time, done at 284.4 s). No reference re-recorded: the tests seed the simulation's stream with the
numbers it gave as Math.random, and the films draw both from their one generator.

**Cost** (scripts/bench.js, 30 warm + 40 timed steps of 0.2 s, base 19d1caf2 / simCore; the intro's first minute
headless): median ms a step, two runs each interleaved, the machine shared with
other agents' Chrome and tests (60–100 % CPU, so ±30 %): armourRange 128.7, 89.5 / 73.9, 71.0; the city 58.6, 68.7 /
55.0, 61.8; the climbing gym (crag) 16.9, 19.7 / 20.2, 17.2; the intro's first minute (mean) 20.9, 53.4 / 23.2,
38.5. Not slower. The office film headless 1260 s / 1057 s wall for the same 1422 steps.

**Left:** the wall-clock budgets (hazard 11: `Simulation.advance` drops what it cannot step in its budget and steps
a frame's remainder as a short step; sim/patches.js advances the detail patches by milliseconds, and their heat
goes back to the coarse heater): not done; a count budget with the remainder carried changes how the main loop
steps and wants measuring in the browser. Not on the simulation's stream yet: walk/ (the player's own code, per
frame) and rig/. Per-system sub-streams (one per kind of thing, so that adding a rabbit does not change a squad's
draws) not made: one stream for the simulation. Ids are not reset per world (two places alive at once, the films',
share the counters): saved and restored instead.
