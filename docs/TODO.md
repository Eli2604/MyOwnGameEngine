# To do: what is still open

The open work, in the order it is to be done. What the engine does is described in
[docs/engine](engine/README.md); what each built feature has left, in detail, is under its phase in
[PLAN3](plans/PLAN3.md) (*What's left*) and in each engine page's *Known limits*. When an item is done,
take it off this list and record it in its plan phase.

## Being built now

- **The user's bugs of 2026-11-30** (branch `userBugs`): item 1 under Next.

## Next

In this order:

1. **Bugs reported by the user (2026-11-30):**
   - **A freezing morning** (`winterMorning`): the driver does not walk; a lot of flicker when the camera changes.
   - **The crag** (`crag`): the soldiers climb, but unnaturally: legs crossed to push up, and at the ledge they jump straight up instead of mantling over it.
   - **Going back in a Chrome tab does not free the memory**, so the machine stays slow: likely the back/forward cache keeping the page (its WebGL context, workers and world) alive. Release everything on `pagehide` (dispose the renderer, terminate the workers, drop the world) or opt out of the cache.
   - **The showcase reloads shaders every time a card is opened** (each card opens `?scenario=…` as a new page). Switch scenes inside one page that stays loaded, and compile the shared shader programs once while the showcase opens, so each scene runs smoothly.
2. **The Terrain editor, more** (user, 2026-11-30):
   - **A topographic map:** contour lines and height colouring, with the ground materials and the vegetation drawn clearly.
   - **Weather in the editor:** set wind, rain, snow and temperature there and see their effect at once (trees swaying, rain, snow cover).
   - **Areas with a character:** paint an area as volcanic (hot ground, steam, lava where it is hot enough: no volcano object needed), eternal snow (a snow line, glaciers), or boulder fields.
   - **Water flowing downhill:** heavy rain on a slope runs off into rills and streams, and becomes a mudflow on loose soil.
   - **More forests and vegetation:** needle forest, oak and mixed broadleaf, jungle (palms, lianas, ferns, broad leaves), each by area.
   - **More grounds:** white sand, black (volcanic) sand, pebbles, desert dunes and beaches; underwater seaweed, coral and sea grass; hot springs.
   - **Waves by the sea floor, wind and moon:** wave height and shape from the depth below (shoaling, breaking on a shallow shore), the wind, and the tide from the moon (and sun) with its range.
   - **Water that evaporates and floods:** ponds and rivers lose water to sun and warmth and rise in rain until they overflow their banks.
   - **Vibration and pressure waves:** a tank, helicopter or jet shakes the ground, ripples water and makes leaves and trees tremble, also over the sea (rotor downwash spray). A bomb sends a shockwave across water, with its splash.
   - Existing to build on: the volcano and island models (models/archipelago.js, models/fantasyIsland.js), the sea's wave spectrum (sim/buoyancy.js `waveSpectrum`), rain puddles (sim/rainPuddles.js), the moon's position (sim/sky.js), evaporation in the air (sim/air.js).


### What the built features have left

One line each; the details are under the phase.

- **Groups** ([CS](plans/PLAN3.md#phase-cs--groups-a-module-for-groups-of-agents)): Play reading the group's flocking weights; a pack's hunt; the herds' leader and a polygon home in Play; fish and apes on the stage; a Story action that spawns a group; members picked one by one.
- **Objects** ([CT](plans/PLAN3.md#phase-ct--objects-a-module-for-designing-objects)): screened Poisson; the fingers' grip and the far figures for a carried object; normal and roughness maps of an imported model's textures; booleans' results remeshed; a Story spawn at a named place.
- **The Rig** ([CJ](plans/PLAN3.md#phase-cj--the-editors-top-bar-in-two-levels-the-rig-laid-out-as-edit-world), [CK](plans/PLAN3.md#phase-ck--the-rig-around-named-agents-the-panels-hit-zones)): Play picking the Rig's agent and running the storyline on ▶ Play; dog and animal markings drawn; their own figures on the stage; Edit world on the one-dock layout.
- **Animation editing** ([CL](plans/PLAN3.md#phase-cl--editing-any-animation-in-the-rig-parkour-against-its-obstacles)): the animals' skeletons on the stage, the dragon's flow, the docked editors on undo, Bake of the weapon's and fingers' tracks.
- **Sculpting** ([CM](plans/PLAN3.md#phase-cm--sculpting-agents-body-fur-and-cloth-in-the-rig)): a relaxed bind pose; a waiting state in sculpt mode; the woman's own face and pelvis; vessels editable; the near bake off the main thread; flesh for the stand-ins; the weather (phase 5) on the player's own figure, boat and frigate crews and drivers, mud colour per region, a beard of its own for the rime, a splash's spray and the puddles' own splashes drawn, the lean on the crowd's stand-ins.
- **Terrain take-over** ([CN](plans/PLAN3.md#phase-cn--the-terrain-mode-on-scenes-built-in-code)): what a generator placed following the ground; the land round a place and the sea.
- **Zones** ([CO](plans/PLAN3.md#phase-co--gravity-and-time-zones-and-their-spells)): bullets bending; the voxel water in a zone; the nav grid round a zone; a float clip of its own; a ward; the GPU air with zones.
- **Riders** ([CQ](plans/PLAN3.md#phase-cq--riders-on-their-bikes-the-bikes-look-the-kit-on-a-bent-back)): getting off for you; hanging off in a bend; the head up over the bars; your own figure's body.
- **The 2026-11-23 requests**: faces ([BV](plans/PLAN3.md#phase-bv--faces-that-move): lips by sound, wrinkles, beards), clouds ([BW](plans/PLAN3.md#phase-bw--clouds-with-shading)), shores ([BX](plans/PLAN3.md#phase-bx--shores-sand-banks-the-swash-and-dunes)), apes and fish ([BY](plans/PLAN3.md#phase-by--water-shy-animals-apes-schools-of-fish)), scent ([BZ](plans/PLAN3.md#phase-bz--the-dogs-scent-what-fades-it)), window entry and flares ([CA](plans/PLAN3.md#phase-ca--soldiers-in-through-the-windows-a-blocked-way-laser-marks-flares)), mirrors and glass ([CB](plans/PLAN3.md#phase-cb--senses-mirrors-glass-and-the-light)), cameras ([CC](plans/PLAN3.md#phase-cc--security-cameras-and-their-power)), creak ([CD](plans/PLAN3.md#phase-cd--wooden-floors-creak)), the winter car ([CE](plans/PLAN3.md#phase-ce--exhaust-the-car-in-winter-shaped-car-bodies)), the office film ([CG](plans/PLAN3.md#phase-cg--the-office-raid-the-second-demo-film)), the road and wind ([CH](plans/PLAN3.md#phase-ch--the-road-under-the-wheels-the-weather-and-the-wind-on-a-car)), the night's light ([CI](plans/PLAN3.md#phase-ci--the-nights-light-and-the-fixes-after-the-seventh-browser-check)).
- **Quality tiers** ([CF](plans/PLAN3.md#phase-cf--quality-scales-with-the-hardware-the-audit)): 2K textures on ultra, shadow cascades, screen-space reflections, hair and cloth on figures, forest billboards, the view distance.
- **Weapons and the view** ([CV](plans/PLAN3.md#phase-cv--weapons-as-things-attachments-the-sniper-first-or-third-person-a-follow-camera)): the AI's grenadiers on the launcher and its tactical reloads; your first-person arms (blocks, the reload a tip of the gun); the ghillie suit drawn and its camo by the green; a range card; the AI's long shots bent by drop and wind; Play picking the Rig's agent (so your attachments come from the scene's loadout).
- **The older plans' leftovers done 2026-11-28** (sculpted archetypes, the command post's monitor wall and artillery, the SUV's jointed arms: [PLAN1](plans/PLAN1.md)): the plate armour not sculpted; no night look on the wall, the guns off the map; the linkage follows the reduced ride model, no steering in it.
- **PLAN2 J's harbour**: its moving equipment is not voxels, the hull does not sail, the gate and the rail spur are not served ([PLAN2 J](plans/PLAN2.md#phase-j--the-harbour)).

### Later

- **In progress**: the grid solvers (heat, air, smoke, water) on the GPU with WebGPU compute, the CPU kept as fallback; one rigid-body core for vehicles, debris, props and ragdolls; room acoustics (echo and reverb from a space's size and contents).
- **Vehicles on the shared engine**: boats, the helicopter and the jets still on their own models ([vehicles: known limits](engine/vehicles.md#known-limits)).
- **Scale and rendering**: larger worlds streamed in seamlessly (levels of detail, occlusion culling) instead of places built on arrival; global illumination, better shadows, temporal anti-aliasing, reflections; volumetric smoke, steam and fog instead of particles; authored models.
- **Animation**: motion-captured clips and smooth blending; full-body IK on uneven ground (done: a driver's hands on the wheel, operator/rig.js `wheelHands`; the crew's hands and feet on ropes, bars, rungs and footropes, `setIKPose`; a rider's hips, grips and pegs, render/riderIK.js); facial animation beyond the rig (BV).
- **Audio**: recorded samples beside the synthesised sounds (no sample loader yet); sound muffled through walls and doors, mixing groups, a better 3D model.
- **AI and tools**: a general navigation mesh for walkers and vehicles; a behaviour-tree editor and a debug view of AI decisions; an asset browser, visual scripting.
- **Game layer**: saves of every place visited ([editor: known limits](engine/editor-and-tools.md#known-limits)); gamepad vibration, an analogue helm and train cab; the editor, HUD and agents' lines translated; colour-blind palettes for the world; multiplayer.
- **Platforms**: mobile tuning (consoles are out of reach for a browser app).

## Known problems

Bugs and look issues to fix, one line each:

- **The AAA look on the other scenes** (AV, branch `aaaScenes`, merged 2026-12-01, node-tested only): the dressed carrier, house, armour range, tank field and city canopies not yet seen in the browser; the great forest's fog volume draws a dark screen-aligned rectangle and a fine stipple at medium; the city and house not re-measured at medium and low.
- **After the round-3 fixes (2026-11-30):** the first-person view is still poor: a blocky rifle and the right glove a round lump under the sight, no finger on the trigger; a pistol held with the rifle's two-handed grip; in the x-ray and echo views the knights' armour and helmets are dark opaque blocks over the radiograph; the aurora's ribbons end in a straight vertical edge seen edge-on; the echo's organs faint.
**Browser check round 3 (2026-11-28, captures in %TEMP%claudeerify-round3):**
- ~~**Groups is unusable:** the preview stage throws every frame (`render/enemies.js:764` `world.events.length`, then `.step`; the preview world has no events or voxel fields: `ai/groupBehaviour.js` `previewWorld`, `groups/stage.js:232`), so the view freezes and switching groups or sections does nothing; placing a group fails (`placeGroup → setMode → flush` throws).~~ Fixed (branch `editorFix`): the preview world carries an empty voxel grid and no events (ai/groupBehaviour.js `emptyGround`); every preset previews, Place puts the patrol in with its route (test/groupsStage.test.js; captures in %TEMP%claudeedfix-shots).
- **Sculpt: changing a hairstyle or beard after a build switch** (woman → average) turns the figure into the clothed body drawn as skin (no legs, a floating torso, headset and glasses back); the woman's 1.69 m skeleton sticks after switching back; "short" hair reads as a skin cap; skinny has a dark hole at the neck; the woman keeps the male head with a neck seam; Heavy reads 149 kg in Body and 99 kg in the sculpt; the dog's Groom panel is titled "Soldier".
- ~~**Third person:** your figure is a flat unlit grey silhouette; the first-person rifle is a blocky low-poly model; the HUD text overlaps the scope.~~ Fixed (branch `playerFix`, [CV](plans/PLAN3.md#phase-cv--weapons-as-things-attachments-the-sniper-first-or-third-person-a-follow-camera)): the figures' program compiled from the walk's start, your figure armed and in your loadout; the viewmodel from the figure's sculpt; the HUD beside the scope.
- ~~**Weapons as things:** spent cases rest about 20 cm under the ground surface (`sim/brass.js` ground height) so they are not seen; the dropped magazine is not seen; the bullet cam's round is a thin white line; the launcher on the Rig rifle not seen close up.~~ Fixed (branch `playerFix`): the cases and magazines on the voxel column's top, the magazine drawn above the ground; the round a bullet with a trail, framed; the launcher drawn at the rifle's handguard, the Rig's close-up on the weapon.
- ~~**winterPass:** the exhaust plume never shows (883 live puffs); no snow builds on the parked car; the red car's roof floats on thin pillars over an oversized glass wedge; near-camera snowflakes are large soft squares and hard white squares by the wheels.~~ Fixed (branch `lookFix`: the plume's mixing line in vapour pressure, the parked car under the snow lying round it, pillars and a roof panel, soft round flakes and spray).
- ~~**Motocross:** dust is hard square pixels; the tyre track is a stair-stepped strip; a black box hangs under the rear fender; the bicycle's wheels read as dark discs without spokes.~~ Fixed (branch `lookFix`: soft round spray, the marks on the ground's ramps, the plate holder gone, spokes in the far build too). Also the riders' hands kept on the grips through clip changes.
- ~~**Terrain take-over:** undo and redo take ~1.1 s (the stroke itself 0.2 s) and a redone stroke shows untextured grey cubes.~~ Fixed (branch `editorFix`): on the city the layer is twice in the scene's JSON (its zone too), so `quickRestore` never matched and loaded the scene whole; now undo 0.20 s, redo 0.19 s, in place, the redone bump textured. The grimy building with dark windows is the city's own look in that light: it stays the same through the undo and the redo.
- **Objects:** ~~the lathe takes the photo's background colour onto the surface along the seam, with horizontal ridges; a sculpted textured import is labelled "Designed" with a ghost region, its dents faceted; a carried log passes through the rifle; the 3D view renders at low resolution~~ (fixed, branch `editorFix`: the ghost, the stale face count and the blurred view were a second Objects stage mounted under the first); still open: the point-cloud mesh is speckled; the lathe keeps faint banding in its shading.
- ~~**Riders (user, 2026-11-28):** the hands are not always on the grips, on the motorcycle and the bicycle (branch lookFix).~~ Fixed (branch `lookFix`): the hands were eased from their old place at each clip change; now held to the grips every frame (worst under 2 cm).
- ~~**The anatomy views (user, 2026-11-28):** echo: the veins and arteries too straight and their colours too hard: they should curve, branch and taper, in soft ultrasound colours. X-ray: the skeleton too straight and hard; the whole body should read as a grayscale radiograph, translucent, the bones bright and anatomical (branch lookFix).~~ Fixed (branch `lookFix`): the x-ray a greyscale radiograph with shaped bones; the echo's vessels wander, taper and branch in muted colours.
- ~~**Night sky:** the aurora's curtains have a hard lower edge (the tops fade); the blood moon has no surface detail.~~ Fixed (branch `lookFix`: a soft wavering lower edge, softer rays; the moon's maria, highlands and rays; the white blobs over the track in `k3_blood_moon.png` were the bikes' dust drawn unlit, now lit as the scene).

- Cloth (sculpting phase 4, branch `sculptCloth`, merged 2026-11-28; [CM](plans/PLAN3.md#phase-cm--sculpting-agents-body-fur-and-cloth-in-the-rig)): an obese chest pokes through the shirt where it meets the arm; small slits at the shoulder seams and armpits; the plate carrier over cloth not seen in a browser; the drape runs on the main thread the first time (0.3–0.6 s a garment); under a pattern the soldier's headset goes.
- Hair and fur (sculpting phase 3, branch `sculptFur`, merged 2026-11-28; [CM](plans/PLAN3.md#phase-cm--sculpting-agents-body-fur-and-cloth-in-the-rig)): long hair reads as flat stringy cards and pokes through helmets and hats; short hair, stubble and brows are heavy close up; a groomed dog's coat looks patchy with shaggy pale leg columns; the wet highlight can glare on a beard; the hair casts no shadow; hoofed beasts, the fox, apes and monkeys have no groom of their own; the Groom tab's style lists don't refresh when the hairstyle changes elsewhere.
- After the polish fixes (branch `polishFixes`, merged 2026-11-28; node-tested only): ~~the lapping car's roof slab in winterPass not confirmed gone~~ (the glasshouse given pillars and a roof panel, branch `lookFix`); snow on the windscreen's foot and in the wheel arches not drawn; after a terrain stroke the ground-cover tufts over a raised spot keep their old height, and painted vegetation still rebuilds the whole scene ([CN](plans/PLAN3.md#phase-cn--the-terrain-mode-on-scenes-built-in-code), [CP](plans/PLAN3.md#phase-cp--the-winter-look-and-what-the-wind-carries)).
- Night sky: ~~the aurora's curtains end in a hard outline at their top and bottom instead of fading out~~ (the lower edge softened, branch `lookFix`; the top already faded) ([CU](plans/PLAN3.md#phase-cu--the-night-sky); `aurora_overhead.png`); faint vertical stripes in the dark sky in every capture, cause not looked into.
- Office film: the office came back once without its finishes after the lab and the motorway, cause not found ([CG](plans/PLAN3.md#phase-cg--the-office-raid-the-second-demo-film)).
- Clouds: a faint lattice under a closed storm deck at a few frames a second; a rotated or blue-noise jitter would take it ([weather: known limits](engine/weather-sky-water.md#known-limits)).
- Terrain: a raise next to a building lifted its roof's ground and made it grassy ([CN](plans/PLAN3.md#phase-cn--the-terrain-mode-on-scenes-built-in-code)).
- winterPass: the road on the hill is still stepped paving, not a ramp ([CP](plans/PLAN3.md#phase-cp--the-winter-look-and-what-the-wind-carries)).
- Shores: two straight dotted dark lines across the dry sand and the dunes, cause not found ([BX](plans/PLAN3.md#phase-bx--shores-sand-banks-the-swash-and-dunes)).
- The kraken is a flat stand-in for seconds after a jump to its beat: compile its programs ahead ([creatures: known limits](engine/walk-through-and-creatures.md#known-limits)).
- The frigate's lowest strakes make a stepped edge in a trough ([vehicles: known limits](engine/vehicles.md#known-limits)).
- Open boats swamp in the page where node keeps them up ([vehicles: known limits](engine/vehicles.md#known-limits)).
- X-ray and echo draw the anatomy's pose per stance, not the figure's animated bones ([people: known limits](engine/people-and-ai.md#known-limits)).
- While the figures load, a hip-thrown man flies upright and the stand-ins hold nothing in their hands ([people: known limits](engine/people-and-ai.md#known-limits)).
- Opening cameras: the great forest's in a tree crown, riverPatrol's facing away from the camp; the river camp's smoke a large white cloud ([performance: known limits](engine/performance-and-rendering.md#step-and-frame-times)).
- tankDuel at night: its conjured fog barely shows ([weather: known limits](engine/weather-sky-water.md#known-limits)).
- Wet wood burns too well: the burn rate has no moisture term ([fire and air: limitations](engine/fire-and-air.md#limitations)).
- A car's cabin overheats with the heater left on (no thermostat) ([CE](plans/PLAN3.md#phase-ce--exhaust-the-car-in-winter-shaped-car-bodies)).
- surveilPost: the first contact still comes at ~4 s ([CC](plans/PLAN3.md#phase-cc--security-cameras-and-their-power)).
- 30 fps at medium is not reached on the laptop: the GPU air's readback, `structure()`'s scan, the activity scans, draw submission ([performance: step and frame times](engine/performance-and-rendering.md#step-and-frame-times)).
- The load time: 35–50 s against the 20–30 aimed at; the figures' program, the material variants, the compile order ([performance: the load time](engine/performance-and-rendering.md#the-load-time)).
- Tests that fail under load or on some seeds (the catacomb door, the dolphins' pod, the fox) ([performance: tests](engine/performance-and-rendering.md#tests)).

## Verification

Still to see in a real browser:

- **Weapons and the view** ([CV](plans/PLAN3.md#phase-cv--weapons-as-things-attachments-the-sniper-first-or-third-person-a-follow-camera)): node-tested; the captures of the browser check are in the phase (brass, a reload, the Rig's attachments, the scope, both views, the bullet and drone cams); not heard yet (the cases' ticks, the suppressed report).
- **This round, not all seen yet**: Groups ([CS](plans/PLAN3.md#phase-cs--groups-a-module-for-groups-of-agents)); the winter look and wind-blown snow ([CP](plans/PLAN3.md#phase-cp--the-winter-look-and-what-the-wind-carries)); sculpting with the bare body, and mouse-wheel zoom in sculpt mode ([CM](plans/PLAN3.md#phase-cm--sculpting-agents-body-fur-and-cloth-in-the-rig)); the new bikes ([CQ](plans/PLAN3.md#phase-cq--riders-on-their-bikes-the-bikes-look-the-kit-on-a-bent-back)); Objects beyond the 2026-11-28 check: import, export, the Rig's and the Story's use ([CT](plans/PLAN3.md#phase-ct--objects-a-module-for-designing-objects)).
- **Not seen or heard**: the road, the weather and the wind on a car in `winterPass` (CH); the dog's scent (BZ, no scene shows it); the creaking floors (CD).
- **Done in node, mostly not seen** (PLAN3 BI–BU): the sea battle, voyages, a shipyard repair, the intro at speed on a GPU, the ballistics' and the sea's sounds, the forests' creatures, the forest floor, hail, the castle's court, the submarine, the feast; the saves, Access tabs and profiler on an idle machine.
- **AV, written but not seen**: the scanned sets at the dock, in the great forest and the city; the city's road markings, props and gravel roofs; the fog volume (a dark band on the forest's path at medium, to look into); the steam's wisps; the scenes dressed 2026-11-30 (the carrier's non-skid deck and painted hull, the house's rooms, the camp, the armour range's grass, the tank field's tree lines, the city's canopies); the frame times again with the mirror's beat on a quiet machine ([AV](plans/PLAN3.md#phase-av--the-aaa-look-on-the-other-scenes)).
- **Faces**: the close-ups in the scenes (the captain's papers, the tavern's locals, the intro's gentleman) taken again ([BV](plans/PLAN3.md#phase-bv--faces-that-move)).
- **On a discrete GPU**: that auto starts at high and climbs to ultra, and each tier's cost ([CF](plans/PLAN3.md#phase-cf--quality-scales-with-the-hardware-the-audit)).
- **The older list**: poses, sounds, film cameras, sailing, driving, the gate, the smithy, the seated drivers and the crash, the riot, the river patrols, the reef (its GPU frame time), the dolphins and the whale, the colossus and the spray, the armour range, the crash's ragdoll, the furniture fire, the seamen's and villagers' clothes. Most are covered by node tests only.
- **Wanted**: automated screenshot comparisons and frame-time budgets per scene; a profiler view in the app (time per solver per step).
