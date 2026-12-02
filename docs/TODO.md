# To do: what is still open

The open work, in the order it is to be done. What the engine does is described in
[docs/engine](engine/README.md); what each built feature has left, in detail, is under its phase in
[PLAN3](plans/PLAN3.md) (*What's left*) and in each engine page's *Known limits*. When an item is done,
take it off this list and record it in its plan phase.

## Being built now


## Next

In this order:

1. ~~**Requested 2026-12-01: nature's forces**~~ Done (CZ, DE) (one agent each where large):
   - ~~**Earthquakes and tsunamis**, triggered by a Story event (and the editor): the terrain shakes and shifts (cracks, slides, buildings crumbling by their strength), the camera shakes; an undersea quake's tsunami draws the sea back, runs in and floods inland.~~ Done (branch `natureForces`, [CZ](plans/PLAN3.md#phase-cz--natures-forces-earthquakes-tsunamis-tornadoes-and-dust-devils-meteors-and-comets)); buildings do not visibly rock (left there).
   - ~~**Tornadoes and whirlwinds:** a vortex that travels across the land, lifts dust and debris, pulls in loose objects, people and cars, and throws them out; damage along its path.~~ Done (CZ: sim/tornado.js, a travelling wind hose; dust devils too).
   - ~~**Meteor and comet showers that strike:** a comet in the sky (its tail away from the sun) and meteors that reach the ground: a fireball, a crater, a shockwave, fires lit.~~ Done (CZ: sim/meteors.js, render/natureFx.js).
   - ~~**Clouds by the weather:** clouds form, grow and merge with humidity and rain (cumulus to cumulonimbus), darken as they thicken, show rain shafts falling from them, and flash inside with lightning. Drawn from the weather, not a fixed layer (render/clouds.js, sim/clouds.js).~~ Done (branch `weatherLook`, [DE](plans/PLAN3.md#phase-de--clouds-by-the-weather-the-wind-on-the-map-bamboo)).
   - ~~**The Terrain editor:**~~ Done (DE).
     - ~~show the wind's direction and strength (arrows or streamlines on the map and in the view);~~
     - ~~bamboo forests (a bamboo grove as a forest type).~~
2. ~~**Requested 2026-12-01: water and fluids:**~~ Done (branch `waterFx`, [DD](plans/PLAN3.md#phase-dd--moving-through-water-and-blood-in-it-bow-waves-wakes-splashes-a-red-cloud-carried-downstream)).
   - ~~**Blood mixing into water:** blood spreads and dilutes as a cloud in water (ponds, the sea, a river carrying it downstream), reddening it by concentration.~~
   - ~~**Moving through water:** wading, running, swimming or driving through water makes a bow wave, a wake and splashes, by speed and depth. The wading ripples of PLAN3 R exist; extend them to a real wave shape on the surface.~~
3. ~~**Requested 2026-12-01: forces, damage and destruction:**~~ Done (branch `destruction`, [DC](plans/PLAN3.md#phase-dc--forces-damage-and-destruction-action-and-reaction-fragments-that-hit-walls-that-fall-tanks-that-crush)).
   - ~~**Action and reaction:** every shot kicks back its gun, the shooter and the vehicle. A tank rocks on its suspension when it fires, a rifle lifts, a heavy gun pushes its gunner back. Recoil exists in part; make it a force on the bodies.~~
   - ~~**Fragments that hit:** an explosion's pieces (and a wall's debris) strike agents and walls with their momentum: wounds, knock-downs, holes.~~
   - ~~**Walls that fall under their own weight:** a wall shot through or blasted loses support and crumbles or topples by its load, falling on whoever is beneath (crushed, killed).~~
   - ~~**Tanks crush what they drive over** by their weight: crates, barrels, cars (flattened), fences, small walls. Add to the armour range showcase a car, crates and a small pond to drive over and through.~~
4. **Requested 2026-12-01: agents:**
   - ~~**Spells:**~~ Done (branch `bodyCombat`, [DF](plans/PLAN3.md#phase-df--spells-aimed-and-unseen-what-can-happen-to-a-body-the-senses-dulled)).
     - ~~invisibility: a shimmer when moving; seen by dogs or heat;~~
     - ~~every spell can be aimed at a place, with a radius;~~
     - ~~spell areas drawn with a fluid-like shader edge (the zones' shimmer exists: CO).~~
   - ~~**What can happen to a body:**~~ Done (branch `bodyCombat`, [DF](plans/PLAN3.md#phase-df--spells-aimed-and-unseen-what-can-happen-to-a-body-the-senses-dulled)).
     - ~~set on fire (exists in part: bodyFire);~~
     - ~~crushed by falling bricks;~~
     - ~~thrown aside by a blast;~~
     - ~~losing limbs or the head to a sword stroke or an explosion (severed parts with the anatomy, bleeding).~~
   - ~~**Crews with skills:**~~ Done (branch `crewsShips`, [DG](plans/PLAN3.md#phase-dg--crews-and-groups-by-their-skills-ships-damaged-piece-by-piece)):
     - ~~ships, tanks and other vehicles have a crew whose skills matter: gunner, driver, helmsman, loader~~;
     - ~~a ship has gear and a load (cargo, powder, shot) that weigh and burn~~;
     - ~~fire arrows on a crew, a burning deck~~.
   - ~~**Senses:**~~ Done (branch `bodyCombat`, [DF](plans/PLAN3.md#phase-df--spells-aimed-and-unseen-what-can-happen-to-a-body-the-senses-dulled)).
     - ~~dust (from a blast in sand, a sandstorm) blinds and makes them cough;~~
     - ~~a flashbang blinds for seconds (flashbangs exist in part);~~
     - ~~a close bang deafens for a while (muffled sound, ringing), makes them dizzy, and spoils the aim.~~
   - ~~**Rigging on vehicles and doors:** cars, doors, hatches and boats rigged and animated in the Rig (doors opening and closing, getting in and out, boarding and leaving a boat), and used by the agents.~~ Done (branch `rigVehicles`, [DA](plans/PLAN3.md#phase-da--rigged-vehicles-and-doors-getting-in-and-out-by-a-clip-a-clips-soundtrack)).
   - ~~**Groups use the skill trees:** a group assigns its members to positions by their skills (the archer with fire arrows, the best driver at the wheel, the medic), and a group's own skills shape its tactics.~~ Done ([DG](plans/PLAN3.md#phase-dg--crews-and-groups-by-their-skills-ships-damaged-piece-by-piece): ai/crewSkills.js groupTactics).
   - ~~**Skills gained in the Story:** learning by training at a place (a training camp, a school, a master), unlocking nodes of the tree.~~ Done ([DG](plans/PLAN3.md#phase-dg--crews-and-groups-by-their-skills-ships-damaged-piece-by-piece): ai/training.js).
   - ~~**Securing a vehicle before getting in:** under fire, or suspecting a threat, a squad secures the area (covering arcs, checking) before mounting.~~ Done ([DG](plans/PLAN3.md#phase-dg--crews-and-groups-by-their-skills-ships-damaged-piece-by-piece): ai/squadVehicle.js, the *secure* phase).
   - ~~**A soundtrack for rigged animations:** an editor panel in the Rig to add sounds and music to a clip on its timeline (cues, volume, loop).~~ Done (branch `rigVehicles`, [DA](plans/PLAN3.md#phase-da--rigged-vehicles-and-doors-getting-in-and-out-by-a-clip-a-clips-soundtrack)).
5. ~~**Requested 2026-12-01: sculpting faces:** eye colour and size, the mouth and lips, teeth, eyebrows (shape, thickness, colour), and the rest of the face, as sculpt sliders and brushes (with the faces lab, faces.html).~~ Done (branch `sculptFaces`, [DB](plans/PLAN3.md#phase-db--sculpted-faces-eyes-mouth-teeth-brows-the-womans-head)): the sculpt mode's 😀 Face tab; the woman's own head.
6. ~~**Requested 2026-12-02: boats and vehicles damaged piece by piece:**~~ Done (branch `crewsShips`, [DG](plans/PLAN3.md#phase-dg--crews-and-groups-by-their-skills-ships-damaged-piece-by-piece); the frigate's parts: src/ship/shipParts.js, the vehicles': sim/vehicleParts.js):
   - ~~**The hull:** a breach takes on water (the boat lists, settles and can sink); fire on the deck spreads and burns through.~~
   - ~~**Masts and spars** break (a shot, a blast, a storm, too much sail in a gale), falling with their rigging.~~
   - ~~**Ropes snap:** cut by a blade, an arrow or a shot, or by overload; a cut stay or sheet lets its mast or sail go.~~
   - ~~**Sails** tear and split, get holes, and catch fire.~~
   - ~~**The damage changes the handling:** speed, steering and heeling follow what is left (sail area, rudder, the water taken on, the rigging still holding). Vehicles likewise: wheels, tracks, engine and steering damaged piece by piece.~~
7. ~~**Requested 2026-12-02: the editor's files: new, open, save as, bake:**~~ Done (branch `sceneFiles`, [DH](plans/PLAN3.md#phase-dh--the-editors-files-new-open-save-as-bake-scenes-as-data)).
   - ~~**New, Open, Save, Save as** for a scene: the scene, its objects, agents, terrain, weather, stories, clips and sounds saved as data, not code.~~
   - ~~**Bake:** precompute what a scene needs to start fast (terrain, meshes, lighting, nav) into its file.~~ The world and its nav map baked; meshes not (no lighting is precomputed in this engine).
   - ~~**The scenes in code become example files** loaded by the editor, using only the engine, objects and sounds, with no code of their own. A scene file can be opened to edit, played as a movie (its clips and story) or played as an environment (a playable place).~~ All 51 scenes and 36 old keys are files; the big worlds are still generated by code that writes them.

- **The Terrain editor, more** (user, 2026-11-30): all done, PLAN3 [CW](plans/PLAN3.md#phase-cw--the-terrain-editor-more-a-topographic-map-weather-areas-with-a-character-forests-grounds), CX, CY.

### What the built features have left

One line each; the details are under the phase.

- **Scene files** ([DH](plans/PLAN3.md#phase-dh--the-editors-files-new-open-save-as-bake-scenes-as-data)): the renderer's meshes not baked; an every-place bake of the Port city large and read whole; the big worlds' generators (fantasyWorld, portCity, the films' scripts) still the source of their files; Save in place needs the File System Access API (else a download).

- **Spells, bodies, senses** ([DF](plans/PLAN3.md#phase-df--spells-aimed-and-unseen-what-can-happen-to-a-body-the-senses-dulled)): the char not seen on the soldier's uniform in the browser; a runner's flames left behind him; a severed part a simple limb (not the figure's mesh cut); crushed by bones, not dented; the dust cloud not drawn of its own; no shimmer of your own; the unseen on the low tiers hidden still, seen running; the AI does not shield its eyes or put goggles on.

- **Forces, damage and destruction** ([DC](plans/PLAN3.md#phase-dc--forces-damage-and-destruction-action-and-reaction-fragments-that-hit-walls-that-fall-tanks-that-crush)): the AI figure does not show the shoulder's kick; tracked fragments not drawn and the statistical ones not on the player or animals; a collapse looks at a 4 m window; a sagging span not drawn bending; the tank crushes by rule (no contact forces), not boats or tanks; the crater's re-meshing costs a ~3 s frame after a meteor strike (the meshing falls back to the main thread).

- **The user's bugs of 2026-11-30, done 2026-12-01** (docs/engine: vehicles, people-and-ai, performance-and-rendering, editor-and-tools): your own climb (walk/rockClimb.js, E at the top) still tops out the old way; the stand-in figures (before the sculpt is in) are not posed on the rock; ~~low is ~45 % brighter than medium in winterMorning (a step of the ladder still shows)~~ (fixed, branch `darkFog`: the x-ray's 96 % dark screen overlay was drawn over every scene with the vision off, and medium's grade crushed what came through it further; without it medium and low within ~3 %); entering the walk froze the headless page 33–44 s the first time; the winterMorning driver is drawn with a rifle on his back; the bfcache path not measured (headless CDP never caches the page).

- **Water on the land and the sea by its floor** ([CX](plans/PLAN3.md#phase-cx--water-on-the-land-and-the-sea-by-its-floor-run-off-mudflows-evaporation-floods-waves-tides), part 2 of the Terrain editor, more): the browser's captures dark (CW's dark frame), the looks not judged; the sheet and the ponds' voxels two models joined at the bank (a pond rises a voxel layer at a time); evaporation not into the air's humidity; no landslides or bank undercutting; one shore wave of the peak period (no sets, rips, drift or set-up); the tide's range the scene's; the run-off ~150 ms a simulated second on a 72 m terrain in heavy rain (a coarser grid for big worlds).
- **Groups** ([CS](plans/PLAN3.md#phase-cs--groups-a-module-for-groups-of-agents)): Play reading the group's flocking weights; a pack's hunt; the herds' leader and a polygon home in Play; fish and apes on the stage; a Story action that spawns a group; members picked one by one.
- **Objects** ([CT](plans/PLAN3.md#phase-ct--objects-a-module-for-designing-objects)): screened Poisson; the fingers' grip and the far figures for a carried object; normal and roughness maps of an imported model's textures; booleans' results remeshed; a Story spawn at a named place.
- **The Rig** ([CJ](plans/PLAN3.md#phase-cj--the-editors-top-bar-in-two-levels-the-rig-laid-out-as-edit-world), [CK](plans/PLAN3.md#phase-ck--the-rig-around-named-agents-the-panels-hit-zones)): Play picking the Rig's agent and running the storyline on ▶ Play; dog and animal markings drawn; their own figures on the stage; Edit world on the one-dock layout.
- **Animation editing** ([CL](plans/PLAN3.md#phase-cl--editing-any-animation-in-the-rig-parkour-against-its-obstacles)): the animals' skeletons on the stage, the dragon's flow, the docked editors on undo, Bake of the weapon's and fingers' tracks.
- **Sculpting** ([CM](plans/PLAN3.md#phase-cm--sculpting-agents-body-fur-and-cloth-in-the-rig)): a relaxed bind pose; a waiting state in sculpt mode; the woman's own face and pelvis; vessels editable; the near bake off the main thread; flesh for the stand-ins; the weather (phase 5) on the player's own figure, boat and frigate crews and drivers, mud colour per region, a beard of its own for the rime, a splash's spray and the puddles' own splashes drawn, the lean on the crowd's stand-ins.
- **The Terrain editor, more** ([CW](plans/PLAN3.md#phase-cw--the-terrain-editor-more-a-topographic-map-weather-areas-with-a-character-forests-grounds), part 1): the browser captures dark (the forest fog's rectangle, likely), the looks not judged; the weather preview capped by the sim's speed on a big world (~0.5× real time at 5 M voxels); the sea plants as voxels (no swaying, the fish not placed by them); no glacier flow; the weather panel not on undo; lianas without leaves along them.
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

- ~~**Inland water draws black** in headless GPU Chrome on plan-humans-world f1646905 (riverBank's stream, shakeLand's pond; blue in round 5's cy1b-pond-close): with or without the `waterFx` branch (%TEMP%\claude\waterFx-shots\base-stream.png); no failed shader programs. It hides DD's blood and waves there.~~ Fixed (branch `blackWater`: since 5594fb70 a glass corner's layer weight reached 5^32 in the voxel surface's blend (render/pbr.js pbrMain), the normals' sum squared passed the float's range and the light came out NaN; water's layer is glass, so every bed against its water drew NaN into the scene copied behind the water, and the refraction showed it black. The sum is now scaled before it is normalized; the stream, the pond, the blood and the wakes seen again in the browser. [Weather, sky and water](engine/weather-sky-water.md#reflection-and-refraction)).
- **Destruction (DC) leftovers:** on the armour range in the browser the driving tank does not wade the pond (in node it drives its lap straight through and wades 0.86 m deep; in the browser, branch `blackWater`'s check, it had planned a 9-point route by t = 39 s, on the pond's leg (lap waypoint 5), ending at (71, 49), not by the pond, and stood still at (106.7, 38.5) from then on); ~~the pond's bank draws as a black block~~ (the inland-water NaN, fixed in branch `blackWater`: the pond is blue; its sheet still shows stepped sides over the bank's near edge); the AI figure does not show the shoulder kick; tracked fragments are not drawn, and statistical hits do not reach the player or animals; a sagging span is not drawn bending; the tank crushes by rule, not contact forces, and not boats or other tanks; re-meshing a meteor crater costs one frame of about 3 s.

**Browser check round 5 (2026-12-02, captures in %TEMP%\claude\verify-round5\):**

- **Groups:** after placing a group, the properties panel shows the World and Weather settings instead of the group (editor.js `placeGroup` → `selectNode`).
- **Grass reads as water:** blue, glossy and tiled, with a hard edge, on the armour range and the tank field (worldSurface, the grass layer in pbrScans and pbrBake).
- **First person:** the gloves draw as big tan balls, not hands; at the hip only the right hand shows and the rifle is half off the corner; the pistol is barely visible; the breathing-apparatus HUD sits over the weapon (walk/viewModel.js).
- **X-ray and echo:** knights' helms and armour are dark opaque blocks (anatomyVision.js). Without the vision, the knight's helm is a plain untextured cylinder.
- **Tank field:** the tree lines are leaf clumps floating with no trunks (render/edgeTrees.js).
- **Water on the land:**
  - run-off and mudflows draw as terrace strips, and the flooded plain as voxel squares (render/rainPuddles.js);
  - a grey see-through V-shaped plane sits at the shoreline at high tide (render/oceanShore.js);
  - at low tide, the sea looks like a canal between meadows.
- **Coral and kelp** can't be seen, from above or below the surface (the CW undersea grounds, the underwater view).
- **City:** the window-glass reflections spill past the frames as blue blotches; the entrance canopies are black bars (render/cityProps.js).
- **seaSpray:** a vertical seam splits the view into underwater and above water. The launch with seamanship off capsizes within 12 s.
- **Underwater charge:** an over-bright glowing blob, with no clear dome (render/shakeFx.js, the bloom).
- **Terrain CW showcase:**
  - the snow peak shows stair-stepped terraces, with a dotted band at the snow line;
  - area outlines climb the tree crowns as white zigzags;
  - the volcanic area is a glow sprite over grey slabs;
  - ground patches have blocky edges.
- **The furnished house:** shadowed walls turn saturated indigo, and the plaster has heavy blotches.
- **The carrier:** the deck is blurred from the default overview.
- **Pond (shakeLand):** hard faceted shards at the near bank.
- **The wrong people for the scene:**
  - soldiers in full kit sit on the house's sofa, drive the winter car, and climb the crag;
  - the seamen's bare feet are boot shapes;
  - a handspike man's torso is a striped cylinder.

  (sim/occupants.js, models/climber.js, render/frigateCrew.js.)
- **The crag's rock** is a flat grey block with sphere and pill holds, like an indoor wall.
- **Winter yard:** the snow has a dark border where it meets the edge ground.

- **The AAA look on the other scenes** (AV, branch `aaaScenes`, merged 2026-12-01, node-tested only): the dressed carrier, house, armour range, tank field and city canopies not yet seen in the browser; ~~the great forest's fog volume draws a dark screen-aligned rectangle and a fine stipple at medium~~ (fixed, branch `darkFog`: not the fog volume but the x-ray and echo's full-screen dark overlay, drawn with the vision off; the fog's dithered steps and its edge showed against that near black. With it hidden the forest at medium is 2.3 × brighter, no rectangle, no stipple; the Terrain CW showcase was the same bug); the city and house not re-measured at medium and low.
- **After the round-3 fixes (2026-11-30):** the first-person view is still poor: a blocky rifle and the right glove a round lump under the sight, no finger on the trigger; a pistol held with the rifle's two-handed grip; in the x-ray and echo views the knights' armour and helmets are dark opaque blocks over the radiograph; the aurora's ribbons end in a straight vertical edge seen edge-on; the echo's organs faint.
**Browser check round 3 (2026-11-28, captures in %TEMP%claudeerify-round3):**
- ~~**Groups is unusable:** the preview stage throws every frame (`render/enemies.js:764` `world.events.length`, then `.step`; the preview world has no events or voxel fields: `ai/groupBehaviour.js` `previewWorld`, `groups/stage.js:232`), so the view freezes and switching groups or sections does nothing; placing a group fails (`placeGroup → setMode → flush` throws).~~ Fixed (branch `editorFix`): the preview world carries an empty voxel grid and no events (ai/groupBehaviour.js `emptyGround`); every preset previews, Place puts the patrol in with its route (test/groupsStage.test.js; captures in %TEMP%claudeedfix-shots).
- **Sculpt: changing a hairstyle or beard after a build switch** (woman → average) turns the figure into the clothed body drawn as skin (no legs, a floating torso, headset and glasses back); the woman's 1.69 m skeleton sticks after switching back; "short" hair reads as a skin cap; skinny has a dark hole at the neck; the woman keeps the male head with a neck seam (the head: her own now, PLAN3 DB; the seam not looked at); Heavy reads 149 kg in Body and 99 kg in the sculpt; the dog's Groom panel is titled "Soldier".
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
