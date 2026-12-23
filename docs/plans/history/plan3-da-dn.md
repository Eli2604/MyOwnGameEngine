# Plan 3, phases DA–DN (history)

*History: this is part of [Plan 3](../PLAN3.md), split by phase group; the index of all phases is in [the history](README.md).*
*Before: [Plan 3, phases CA–CZ](plan3-ca-cz.md). After: [Plan 3, phases DO–DZ](plan3-do-dz.md).*

## Phase DA — rigged vehicles and doors, getting in and out by a clip, a clip's soundtrack

**Status: built 2026-12-02 (branch `rigVehicles`); node-tested; seen in a browser (below).**
The request (user, 2026-12-01; docs/TODO.md item 4): "Rigging also on cars, doors, boats ... ->
animation of doors open/close, boarding/offboarding, ..." and "Rigged animation can have soundtrack,
so editor panel required."

- **Rigged parts** ([rig/rigParts.js](../../../src/rig/rigParts.js) `RIGS`): a car, an SUV, a van, a tank,
  the helicopter, a boat and the jet, and the world's doors (hinged, sliding, double) and barrier
  gates, each part on a pivot, about an axis, within its limits (`partDef`, `clampPart`,
  `partTransform`): doors (hinged; the van's sliding), the boot, the bonnet, the tailgate, the van's
  rear doors and loading ramp, the tank's hatches, the jet's canopy, a boat's gunwale step, stern
  ladder and cabin door, a door's leaf or leaves, the barrier's arm. Limits edited in the Rig are kept.
- **Clips of parts** (`partClip`, `clipsOf`): each part's open and close, and the **two-actor** clips
  of a person and a part (`car.getIn` / `getOut`, the SUV's, the van's by its sliding door, the tank's
  hatch, the helicopter's skid and door, the boat's gunwale step, from the water up its ladder): the
  part's openness keyed over time, the person's line from his stand to the seat (in, up, turn) and his
  figure's clips, their named phases and seat time, their sound cues. Kept edited in the browser
  (`fireSim.partClips`).
- **The Rig** ([rig/partsRig.js](../../../src/rig/partsRig.js); object *Vehicle parts, doors & boarding*,
  or 🚪 in a vehicle's section): the mesh's own parts where it has them, panels where not; every clip on
  the one transport, the person the Rig's figure; a part or the person keyed at the time shown; Save,
  Revert. ([editor-and-tools.md](../../engine/editor-and-tools.md#vehicle-parts-doors-and-getting-in-and-out--parts-rigpartsrigjs-rigrigpartsjs))
- **Getting in and out by them** ([sim/boarding.js](../../../src/sim/boarding.js)): the cars' walk-in
  crews (sim/occupants.js, the same times and phases as before), the squads mounting up
  (ai/squadVehicle.js through ai/vehicles.js `boardingRun`: no more crouch-and-snap), you
  (walk/boardClip.js: from your eyes before you take the wheel, the controls or the oars); the seat
  logic stays each vehicle's. ([vehicles.md](../../engine/vehicles.md#getting-in-and-out-by-the-rigged-clips-plan3-da))
- **The world's doors and gates on their clips** (render/doors.js `doorSwing`, render/gates.js
  `gateOpenness`): eased from where they are, the creak cued at the door.
- **A clip's soundtrack** ([audio/cues.js](../../../src/audio/cues.js), [audio/cueSounds.js](../../../src/audio/cueSounds.js),
  [editor/soundtrackPanel.js](../../../src/editor/soundtrackPanel.js)): cues on a clip's timeline (a
  synthesised sound of the library, or an audio file imported and kept with the clip; time, volume,
  loop, length; music tracks on their own lane), in the Clips folder and the parts' pane; saved with
  custom clips and overrides (ai/customAnims.js) and the parts' clips; played in the Rig, in Play and
  the films (operator/rig.js `clipEvents`, `setCueSink`). Door creaks, the latch and slam, steps on the
  ground and on steel, a ladder's rungs, the engine starting: the boarding clips' defaults.
- **Tests**: [test/rigParts.test.js](../../../test/rigParts.test.js), [test/rigBoardAI.test.js](../../../test/rigBoardAI.test.js),
  [test/soundtrack.test.js](../../../test/soundtrack.test.js); occupants, carSeat, squadVehicle and the
  Rig's tests as before.
- **Seen in a browser** (2026-12-02, one headless GPU Chrome; captures in %TEMP%claudeigVehicles-shots): the
  car with its four doors, boot and bonnet open; getting in mid-way (the figure at the open door);
  the tank, the commander up on the hull by the open hatch; over the boat's side by the gunwale step;
  the Soundtrack panel on car.getIn with its five cues and a music track; no exceptions. The panel's
  rows were stretched by the dock's full-width inputs (fixed after, not re-captured); a mount-order bug
  (the pane before a kind) fixed.
- **Left**: the squads getting out of a boat or a helicopter still step out at once (the cars' by the
  clip); the world draws a double door as one leaf; the car's back doors, boot and bonnet, the van
  and the tank's hatches are panels over the mesh; the person's hands are not pinned to the handle;
  the tank crews (ai/tankCrew.js) and the frigate's boats keep their own ways aboard; the built-in
  figure clips as made carry no cues (an edit adds them).

## Phase DB — sculpted faces: eyes, mouth, teeth, brows, the woman's head

**Status: built 2026-12-02 (branch `sculptFaces`); node-tested; seen in a browser (below).**
The request (user, 2026-12-01; docs/TODO.md item 5): "Further improving sculpting: eyes colours, size,
mouth, teeth, eyebrows, ..." ([people-and-ai.md](../../engine/people-and-ai.md#his-face-sculpted-eyes-mouth-teeth-brows-the-womans-head-simfacesculptjs-rigfacepaneljs))

- **The face as data** ([sim/faceSculpt.js](../../../src/sim/faceSculpt.js)): 38 sliders and three colours
  (iris, lips, brows), the missing teeth; presets (whole faces; eye and brow shapes laid over); kept
  compact in his looks (`looks.face`), saved with the agent (ai/agents.js), into his squad.
- **One uniform array, one program** (`faceUniforms` → `uFX`, 13 vec4s; 'operator-v12'): the eyes moved,
  scaled and tilted with their lids and pit ([operator/faceRig.js](../../../src/operator/faceRig.js) `eyeMove`),
  the lids' arcs and a monolid (`lidPoint`), the teeth's size; the face's shape by smooth fields
  (`faceShape`, FACE_SHAPE_GLSL: mouth width, lips, the bow, corners, nose, cheekbones, jaw, chin, ears,
  forehead, width, a hood, the woman's brow ridge and jaw); the iris (pattern, collarette, crypts,
  limbal ring, pupil, near only in full), sclera, lips, teeth (shade, gaps, missing), brows and age
  lines painted ([operator/garment.js](../../../src/operator/garment.js)). No mesh or program per man.
- **The animation drives it** (the pose first, the sculpt after; the shut lips stay sealed whatever
  their fullness; the teeth seen only with the jaw open).
- **The woman's head**: a woman's body gets it (her proportions as `FEM` deltas, a softer brow ridge,
  rounder jaw); `fem: 0` keeps a man's head.
- **His hair follows** ([operator/hairGroom.js](../../../src/operator/hairGroom.js)): the shells moved by the
  same fields, the brows by the sculpted line and colour; cached by the face's key.
- **The 😀 Face tab** ([rig/facePanel.js](../../../src/rig/facePanel.js), in [rig/sculptPanel.js](../../../src/rig/sculptPanel.js)):
  presets, the groups' sliders, iris swatches, the teeth's toggles, a line said and the expressions,
  the face framed, the body's brushes on his head; live, saved as each slider ends.
- **Tests**: [test/faceSculpt.test.js](../../../test/faceSculpt.test.js), test/sculptPanel.test.js *the 😀 Face
  tab*; faceAnim, garment, groom, groomFigure, bodyLayers, rigAgents, sculptFigure as before.
- **Seen in a browser** (2026-12-02, one headless GPU Chrome; captures in %TEMP%/claude/sculptFaces-shots,
  df-01..12): the program compiles (D3D11); three faces sculpted apart in the lab (blue round eyes and
  full red lips; a green-eyed monolid with angled brows and a broad jaw; grey hooded eyes, straight
  pale brows, a long nose, big ears), and angry; the iris close (fibres, crypts, collarette, limbal
  ring; amber with a wide pupil and a yellowed sclera); teeth with gaps and three missing seen with the
  jaw open, none shut; the woman's head beside the man's (front and three-quarter); the 😀 Face tab in
  the Rig's sculpt mode, a face set through it and saved. After it: the gaps between teeth narrowed
  (they read as a barcode at 0.6) and the bloodshot veins made stronger (not re-captured).
- **Left**: the faces' fields do not reach the long hair's cards (only the shells follow); the lower
  lid stands a little off the skin below it in a close-up (as before this phase); the Face tab frames
  the face off-centre beside the panel; the vertex normals are not turned by the shape's fields (a
  slider at its end shades a little flat); the woman's neck seam (docs/TODO.md) not looked at.

## Phase DD — moving through water and blood in it: bow waves, wakes, splashes, a red cloud carried downstream

**Status: built 2026-12-02 (branch `waterFx`); node-tested; loaded in a browser, its effects not yet seen (below).**
The request (user, 2026-12-01; docs/TODO.md item 2): "Further enhancements to water: blood mixes in the
water; moving/running through water/fluid results in wave shape on water and splashes."
([weather-sky-water.md](../../engine/weather-sky-water.md#moving-through-water-bow-waves-wakes-splashes-blood-in-the-water-simwaterwakejs-simbloodwaterjs-plan3-dd))

- **One wave field round the eye** ([sim/waterWake.js](../../../src/sim/waterWake.js)): 160² cells of 0.25 m
  over whatever water lies there (ponds, rivers, the run-off's sheet, the sea), shallow water's wave
  equation by the depth, banks reflecting a little and damping the rest, a sponge at its edges; nothing
  while nobody moves in the water.
- **The bodies**: men wading, running, swimming (through sim/wading.js `wade`: the agents and you), cars,
  trucks and tanks in a ford, boats under way hold a bow wave (a share of V²/2g, by the depth and their
  size) and a trough behind; faster than the waves they leave a V of half angle asin(c/V) (narrower the
  faster and the shallower), slower they send rings ahead.
- **Splashes by speed**: a runner's feet each stride (none at a walk), a swimmer's arms each stroke, a
  sheet off each side of the wheels or tracks; into the splashes' crowns (render/cetaceans.js) and the
  spray (render/waveSpray.js).
- **Drawn as a real height** ([render/waterFx.js](../../../src/render/waterFx.js), render/waterOptics.js
  WAKE_GLSL): every water's vertices rise by the field (ponds and rivers, the puddles, the sea near the
  eye) and its slope tilts their normals (mirror, refraction, glint). The wading rings of R stay.
- **Blood in the water** ([sim/bloodWater.js](../../../src/sim/bloodWater.js)): a drop falling in, a wound
  under the water; sparse tiles of 0.5 m cells made where it goes, carried by the current (a river's,
  a whirlpool's, the wind's drift on open water) and spread by the eddies as finite volumes (kept), held
  by the banks, settling away in ~15 min; the water reddened by the blood over each square metre
  (haemoglobin's absorption, a dark red scattered back: `wBloodTint`) on the ponds, rivers, the sea and
  the puddles.
- **Costs**: the field ~0.25–0.3 ms a step while live, none idle; the blood ~0.7 ms every 0.2 s for a
  cloud carried down a river (13 tiles), none without blood.
- **Tests**: [test/waterWake.test.js](../../../test/waterWake.test.js), [test/bloodWater.test.js](../../../test/bloodWater.test.js);
  wading, wounds, waterOptics, water, waterConservation, rainPuddles, runoff, seaState, hullSpray, dive,
  shake as before.
- **In a browser** (2026-12-02, one headless GPU Chrome; captures in %TEMP%/claude/waterFx-shots): the
  scenes load and the shaders compile (no failed programs), the field and the blood step in the page
  (the stream of riverBank: 1.5 l spreading over 3–6 tiles, ~0.2–0.6 ms a step; a runner across it: the
  field live at ~0.7–1 ms a step, his splashes in the pool; a swimmer down it). But the inland water of
  riverBank and shakeLand draws black in headless Chrome on this base (f1646905) with or without this
  branch (base-stream.png against mine-stream.png), so the blood's red and the waves' shape could not be
  seen there; terrainWater has no sim/river.js river (the run-off's) and the tank in shakeLand did not
  take a lap set across its pond: the river and the ford are node-tested only.
- **Left**: no dispersion in the field (a fast boat's V narrows past Kelvin's 19.5°; deep water's slow
  movers send rings, not Kelvin's fan); 40 m round the eye only; the waves move no floating things; the
  blood is one layer through the depth (no plume seen from under the water), not carried by the
  run-off's flow; the vehicles' sheets are the front wheels' only.

## Phase DC — forces, damage and destruction: action and reaction, fragments that hit, walls that fall, tanks that crush

**Status: built 2026-12-02 (branch `destruction`); node-tested; seen in a browser (below).**
The request (user, 2026-12-01; docs/TODO.md item 3): "Shooting: action = reaction, the tanks, guns
also move slightly due to force back." "Exploding pieces also have impact on agent, walls, ..; a wall
can crumble on its own weight after being shot at and fall on an agent who dies, ..." "Tank driving
over objects will crush them due to its weight eg crates, cars, ...; Add this also to the Armour range
showcase (riding over car, crate, having a small pond, ...)."

- **Action and reaction** ([sim/reaction.js](../../../src/sim/reaction.js)): every shot pushes back on
  what fired it by the round's momentum and its gases' (I = m v + m_c · 1500 m/s): the tank's hull
  surges, nods back on its torsion bars and rolls from a shot to the side (`hullKick`, 26–35 kN·s);
  a 12.7 mm on a pintle shakes its jeep's or boat's body (an impulse at the gun) and pushes its gunner
  (`gunnerPush`); the rifle's rise one rule for the AI and for you (ai/recoil.js `riseFor`, by the
  hold: aimed, the hip, a bipod) and its kick into the shoulder (`shotReaction`); the command post's
  howitzers run back and slide on their trails (`trailRecoil`).
  ([physics-and-sound.md](../../engine/physics-and-sound.md#action-and-reaction-simreactionjs))
- **Fragments** ([sim/fragments.js](../../../src/sim/fragments.js)): a cased charge's pieces by the
  Gurney speed and the air's drag; 24 a burst tracked (96 at most) against men and voxels, the rest
  statistically (Poisson hits on the men in the open); wounds by the anatomy, knock-downs by the
  blast's impulse and the pieces' momentum, masonry chipped and cracked, thin walls holed, glass broken.
  ([physics-and-sound.md](../../engine/physics-and-sound.md#fragments-simfragmentsjs))
- **Walls that fall under their own weight** ([sim/collapse.js](../../../src/sim/collapse.js)): a wall
  shot, blasted or chipped is looked at round the damage: a row crushed by the load over it, a span
  over a breach sagging (cracking a step at a time) and coming down, a wall without its foot toppling;
  what falls crushes, wounds or kills the men under it by its energy and buries them; their friends
  dig them out. ([physics-and-sound.md](../../engine/physics-and-sound.md#walls-that-fall-under-their-own-weight-simcollapsejs))
- **Tanks crush what they drive over** ([sim/tankCrush.js](../../../src/sim/tankCrush.js)): walls and
  crates by their bending strength against its push (a 2 m bunker stops it), cars shoved, climbed and
  flattened (roof to the sills, glass out), loose crates and drums flattened, saplings snapped, a pond
  waded with a bow wave and the water's drag; its drivers no longer stop for them; it sits on its
  tracks (sim/groundContact.js). The **armour range** has them on the driving tank's lap, out of the
  firing lane: a car, five crates, three drums, a fence, a pond in a low bank, a sapling
  (models/looseProps.js for the loose ones). ([vehicles.md](../../engine/vehicles.md#the-armour-range-the-tanks-gun-the-rocket-truck-the-naval-launcher))
- **The meteor strike's stall** (CZ's): the simulation alone does not stall in node (a strike's first
  steps a few hundred ms); what a strike throws at the page at once is bounded: at most 8 new rigid
  chunks a step (4000 voxels; physics/simPhysics.js `capture`), at most 16 debris landings a step
  heard (sim/vessels.js `LANDINGS`: each was a synthesised impact sound).
- **Tests**: [test/destruction.test.js](../../../test/destruction.test.js) (recoil momentum = the round's;
  the hull nods and rolls; fragments wound and knock down; a breached wall comes down on a man, buries
  him, he is dug out; a tank crushes a car, crates, drums, a fence and a sapling but not a bunker; the
  strike's cost bounded); test/armourRange.test.js (the driving tank's lap through the props; the
  bunker test given 62 s for its nine or ten rounds); test/tankCrew.test.js (the crew's advance seen on
  its way: on its tracks it gets there in under 6 s); recoil, arms, weaponState, sway, ballistics,
  impact, wounds, combat, fixes, furniture, carCrash, crashDamage, cars, rigid, nature, quake, shake,
  military as before.

- **The stall traced in the browser** (2026-12-02, one headless GPU Chrome, `shakeLand`, low): the
  culprit was not the fragments: the strike made 2–5 rigid chunks (felled trees) and ~300 ejecta. The
  meteor's flash (render/natureFx.js) was a PointLight hidden until the strike: shown, it changed the
  scene's light count and every lit shader recompiled (this machine's first compile of the scene's
  programs: ~38 s in `getProgramInfoLog`). Kept in the scene, dark until used (as render/enemies.js
  does its flash-bang's): the strike's frames after it at most 3.2 s (the crater re-meshed on the
  main thread: "world surface meshing back on the main thread"), no stall.
- **Seen in a browser** (2026-12-02; captures in %TEMP%\claude\destruction-shots): the firing tank's
  hull nodding back with the shot (`tank-fire-1.png`, 35.4 kN·s, its nod 0.39°, settled in 0.25 s);
  the driving tank's lap: the car crushed flat with its glass out, the crates and drums flattened in
  its tracks (`crush-12.png`); a grenade beside a man by the brick wall: he is down, nine fragment
  wounds by the anatomy, the wall chipped (`frag-2.png`); a breach shot through the wall's foot: the
  brickwork over it sags and comes down on the man in it, 960 J on his head, dead and buried under 24
  pieces (`wall-fall-3.png`).
- **Left**: in the browser the driving tank's lap went round the pond (its route there differs from
  node's, where it wades 0.86 m deep), and the pond's bank drew as a black block (the dark terrain
  water seen in CW's captures) — not looked into; the AI's figure does not show the shoulder's kick;
  tracked fragments are not drawn; the statistical hits do not reach the player or animals; a
  collapse looks at a 4 m window; a sagging span is not drawn bending; the tank crushes by rule, not
  by contact forces, and not boats or tanks; the crater's re-meshing costs a ~3 s frame.

## Phase DE — clouds by the weather, the wind on the map, bamboo

**Status: built 2026-12-02 (branch `weatherLook`); node-tested; seen in a browser (below).**
The request (user, 2026-12-01; docs/TODO.md item 1, *nature's forces*): "clouds form, grow and merge with
humidity and rain (cumulus to cumulonimbus), darken as they thicken, show rain shafts falling from them,
and flash inside with lightning"; in the Terrain editor "show the wind's direction and strength (arrows or
streamlines on the map and in the view)" and "bamboo forests (a bamboo grove as a forest type)".

- **Clouds by the weather** ([sim/clouds.js](../../../src/sim/clouds.js) `cloudTarget`, `stepCloudLife`,
  `cloudLayer(weather, t, life)`; [weather-sky-water.md](../../engine/weather-sky-water.md#clouds-by-the-weather-plan3-de)):
  the sky's life, stepped by the simulation (`sim.cloudLife`, in the sky clock's time): *growth* (fair
  cumulus → congestus → cumulonimbus, from humidity × warmth × sun, showers, lightning, hail, a downpour or
  a storm called), *sheet* (nimbostratus, fog's deck) and *cover* (more as the air nears saturation), each
  approaching its target (growth ~4 min, decay ~8). As they grow the heaps merge (a second field of cells
  four times as big mixed in: `uCloudMerge`, one more texture lookup only then), deepen (0.5 → 3.2 km),
  their base sinks, they darken and grow denser. Without a life (pages, tests) the steady state.
- **Rain shafts** (`rainShaftAt`, `rainShaftParams`; render/clouds.js `rainShaft`, `rainAlong`): under the
  cores (a share of the sky growing with the rain, always within the cloud), leaning downwind, a veil under
  a sheet, virga in dry air; marched from the eye to the layer in front of the volume's clouds (`cloudRain`
  steps: 6 medium, 8 high, 12 ultra; render/quality.js), three looks on the flat layer.
- **Lightning in the cores**: in a grown cumulonimbus the sky flashes three times for each ground strike
  (the weather's `lightning`, no longer only in a gale), each in the deepest of twelve places looked at
  round the eye (`stormCoreNear`; render/view.js `lightning`).
- **The wind on the map** ([editor/windMap.js](../../../src/editor/windMap.js); [editor-and-tools.md](../../engine/editor-and-tools.md)):
  🌬 Wind (W) in the Terrain mode: arrows on a grid (filled, as long as the wind is strong, Beaufort
  colours) or streamlines (midpoint steps both ways from seeds), on the map in the top view and at a
  height in the tilted 3D view (tilting with the air's rise), a legend; from the simulation's air
  (sim/airAt.js) or the weather's profile; redrawn twice a second while ▶ Weather runs.
- **Bamboo** ([models/tree.js](../../../src/models/tree.js) `bamboo`, models/treeKinds.js, render/trees.js
  `BAMBOO_SIM_GLSL`, `bamboo` leaf cards): a clump of jointed, hollow culms (internodes 10 → 40 cm, a
  bark segment every three, nodes ringed in the shader, waxy green to olive), branches from every other
  upper node with sprays of narrow leaves, a plume at the tip, a dead culm now and then; evergreen; sways
  ×2.6 a tree (`uSwayK`); burns (a crown fire through the leaves, the culms charred: willow's wood at a
  third of its density). The forest *🎋 Bamboo grove* (`FORESTS.bamboo`: a clump every ~2.5 m over a few
  ferns), the area preset *Bamboo grove*, the map's group *Bamboo*. Instanced and LOD'd as every tree
  (TreeBatch; leaf cards thinned with distance; the culms kept where twigs go).
- **Costs** (node): a cloud-life step ~0.7 µs a simulation step; a shaft looked up in JS ~10 µs, a flash's core found ~25 µs; the wind's arrows
  (256 on a 48 m terrain) 9–15 ms a redraw in the page (92 ms the first in the 3D view), streamlines ~40
  ms; a bamboo clump of 9 culms builds in ~0.2–0.3 s (306 segments, ~2000 wood and ~1000 leaf voxels at
  0.2 m). In the browser: see below.
- **Tests**: [test/weatherLook.test.js](../../../test/weatherLook.test.js) (the clouds' stages in order,
  merging, deepening, darkening, decaying slower; humidity's cover; nimbostratus; shafts under the cores,
  leaning, virga; flashes in the cores; the sim's life; the arrows and streamlines along the wind, in a
  turned frame too; the bamboo clump's culms, internodes, hollowness, branches, the grove's scatter; a
  grove burning); cloudsSky, clouds, terrainCharacter (the bamboo forest's species), terrainMode,
  treekinds, vegetation, trees, foliage, qualityTiers (`cloudRain` a volume field), sky, nightSky,
  windDrift as before.
- **In a browser** (2026-12-02, one headless GPU Chrome, medium; a 48 × 48 m terrain with a hill and a
  bamboo grove of 32 clumps, 6672 bark segments, built in 77–148 s; captures in
  %TEMP%\claude\weatherLook-shots): the wind's arrows on the map (`r2-wind-map-arrows.png`: filled,
  yellow at the 7 m/s breeze's 9 m/s; 256 arrows in 9–15 ms), the streamlines (`wind-map-streamlines.png`,
  2108 segments in 40 ms), the arrows over the topographic map and in the tilted view (`wind-3d-arrows.png`);
  the grove close up (`r2-bamboo-closer.png`: ringed nodes, green to olive culms) and from afar
  (`bamboo-far.png`), in a gale (`bamboo-gale.png`); the sky from fair cumulus
  (`r2-clouds-1-cumulus.png`) through congestus to a cumulonimbus deck with rain shafts slanting under it
  near the horizon (`r3-clouds-3b-shafts-far.png`). The cloud pass at medium (263 × 154): 2.8 ms fair,
  3.3 ms congestus, 3.4–3.6 ms a storm with its shafts, the shafts' march within the noise (±0.2 ms).
  The whole frame on this laptop ran ~1 s with the grove in view (the scene's, with or without the new
  work: the arrows on, the bamboo close or far, the clouds all within it).
- **Left**:
  - The rain shafts read pale far off (the haze they fade into); they are in the sky's picture only, not
    in front of the scene's geometry; a weather zone's shower has no cloud or shaft of its own.
  - The flash in a core is not told apart in a still (the flash's own light dominates the frame).
  - The cloud life is not saved with the scene (a scene starts with its sky grown); no anvil on the
    cumulonimbus; the heaps merge by a second field, not by moving cells.
  - The wind's arrows at 2 m mostly show the weather's wind (the air's grid is asleep in the open: it
    follows the profile there); the hill's lee shows only where the air is awake.
  - Bamboo: the leaf sprays read as clusters from afar; no culms bursting with a crack in a fire; dark
    dead-wood blocks under the grove (the forest's `deadWood` objects) not looked into.

## Phase DF — spells aimed and unseen, what can happen to a body, the senses dulled

**Status: built 2026-12-02 (branch `bodyCombat`); node-tested; seen in a browser (below).****
The request (user, 2026-12-01; docs/TODO.md item 4, *agents*: the bullets *Spells*, *What can happen to
a body*, *Senses*): "invisibility: a shimmer when moving; seen by dogs or heat; every spell can be aimed
at a place, with a radius; spell areas drawn with a fluid-like shader edge"; "set on fire; crushed by
falling bricks; thrown aside by a blast; losing limbs or the head to a sword stroke or an explosion
(severed parts with the anatomy, bleeding)"; "dust (from a blast in sand, a sandstorm) blinds and makes
them cough; a flashbang blinds for seconds; a close bang deafens for a while (muffled sound, ringing),
makes them dizzy, and spoils the aim".
([people-and-ai.md](../../engine/people-and-ai.md#what-can-happen-to-a-body-the-senses-dulled-spells-aimed-and-unseen-plan3-df))

- **Invisibility** (ai/magic.js `castInvisibility`, a node of the Magic branch under Ward): on him, or on
  everyone of his side in his circle, for 8–20 s by skill (fading in 0.6 s, out 1 s; a shot of his own
  shows him a moment). Seen (ai/perception.js `invisK`): still, 2 % of him and only within 2.5 m;
  moving, a shimmer (12 % + 6 % a m/s, out to 30 m). Thermals and any heat sight (`prof.heat`: m.thermal)
  see him as ever; a dog's nose (sim/dogs.js) never looked. A squad with an unseen enemy within 80 m
  goes on thermals; a hurt magician casts it on himself if they have none on (ai/magicAI.js). Drawn: his
  figure hidden, the light behind bent round his outline in a post pass (render/post.js SENSES: up to 4,
  the nearest within 80 m; faint still, strong as he runs).
- **Every spell aimed with a radius** (ai/magic.js `spellArea`, `spellAim`; `castSpell(… { at, r })`):
  a circle within the spell's range and size (fire bolt 0.4–3 m to 30 m, gust, ward, invisibility,
  the local weather 8–45 m, the gravity and time zones ½–1.6× their radius), its cost × r / r0: a fire
  bolt bursts over its circle (fire round its edge, the men in it alight), a gust reaches it, a ward as
  wide, a weather zone or a zone that big there. You: **I held** shows the circle where you look (red
  when it cannot be cast), **the wheel** sizes it, **let go** casts (walk/walk.js); telekinesis and the
  global weather cast at once.
- **Spell areas with a fluid edge** (render/spellAreas.js): each area a disc on the voxels' tops, its
  edge a band of domain-warped noise flowing round and out (ink in water), brightest at the rim, a veil
  inside, swelling in and thinning out; the targeting circle crisp with a turning dashed ring. The
  zones' spheres (render/zoneFx.js) flow the same way at their rim, at the zone's pace.
- **Set on fire** (sim/bodyHarm.js, from `e.onFire` as before: walking into flames, a fire arrow, the
  dragon, a bolt): his clothes burn region by region (the 18 of sim/bodyWeather.js), climbing ×2.2 faster
  than round and ×4 faster than down, faster as he runs; the clothes' fuel used up, the skin charred under
  them (`char`, drawn as a soot crust through the figure's mud mask); harm 9 /s all alight. He panics and
  runs (1.2 s elite … 4.5 s a recruit or a civilian), then **stops, drops and rolls** (rollLeft/rollRight,
  the flames smothered), up once out; water or a downpour puts him out; the dead burn on. Flames drawn
  per region alight, lying along him when down (render/bodyHarmFx.js; LOD 1 / ½ / ⅕ / 0 at 25 / 60 /
  120 m). For all the world's men now (the guards' own catch-fire moved there).
- **Crushed** (`crushBody`, from sim/collapse.js's falling masonry): the part flattened on his figure
  (its bones squashed across the blow, the parts beyond kept), blood pressed out under him; a skull
  past 600 J or a chest past 1400 J dead.
- **Thrown by a blast** (`blastThrow`, from sim/fragments.js's push): past 2.2 m/s of Δv (a 3 MJ charge
  a metre off; a grenade only at contact) he goes as a body through sim/thrown.js (kind 'blast': up and
  out, off walls, down, rolling, hurt by what he meets), drawn limp.
- **Severed** (`sever`; a sword's cut by `severChance`: the blade's energy against the bone's
  strength, a forearm likelier than an upper arm, the neck rarely, a thigh never; a blast by its
  impulse at each limb, `blastSever`: past 380 Pa·s, sure by 1030, two at most): the segments gone
  (sim/anatomy.js `posed`: shots pass where it was), the stump bleeding its artery's rate, an arm
  off no gun, a leg off crawling, the head off dead. The part a body of its own (`w.bodyParts`, 24 at
  most): tumbling, bouncing, rolling to rest, bleeding from its cut, a pool under it; drawn with its
  sleeve or trouser leg, the hand or the boot, the cut showing the anatomy (skin, fat, muscle in
  bundles, the bone's ring and marrow; two bones in a forearm or shin; the neck's spine, windpipe and
  arteries); on his figure the bone folded to nothing and the same cut on the stump.
- **The senses dulled** (sim/senses.js; `e.dulled`, the same rules for you: walk/walk.js): a **flash**
  blinds by how he faces it (in front 5 s at 2 m, to the side a third, behind a twelfth), sight down to
  3 m; a **bang** deafens by its level at his ears (the source's dB at 1 m − 20 log d − the walls; over
  140 dB, 0.6 s a dB, up to 30 s: hearing ×0.06) and over 158 dB makes him **dizzy** (sway, stumbles,
  aim off); **dust** (a blast on sand, soil, ash: a cloud growing to 3.2× the blast's radius, drifting
  with the wind, gone in ~14 s; a sandstorm: sim/sand.js's blowing sand) fills his eyes (cleared over
  3.5 s out of it; goggles or a mask keep it out) and makes him cough (heard, 62 dB). The AI: its sight
  and hearing cut (ai/perception.js `senses`), its shots off by `e.dulled.aim` (the squads' fire, the
  guards'). You: the white and a blur (the visor and the post pass), a sandy haze, double sight, the
  view swaying and wandering while dizzy, the sound muffled (the master's low-pass to 400 Hz) with a
  ringing that fades (audio/sound.js `ringing`), coughing.
- **Costs** (node, 40 men): idle 6–45 µs a step (a flame lookup a man every 0.25 s; the timings spread
  with the machine's load), busy 80–370 µs (10 burning, 10 blinded, a dust cloud, 6 parts flying);
  invisibility, aimed spells: nothing a step but the spell's own. Drawn: render/bodyHarmFx.js 0.1 ms a frame (0.2–0.3 at most) with an unseen man, a burning one, a part and
  its stump; the senses pass one full-screen pass only while it has work (off otherwise); the circles a draw each.
- **Tests**: [test/bodyCombat.test.js](../../../test/bodyCombat.test.js) (the flash by facing, the bang by
  level, dizzy close, worn off; a flashbang in a world; dust on sand and not on concrete, coughing,
  goggles; invisibility still and moving, thermals; the aimed circles' range, size and cost, a zone of
  the circle's size, invisibility on one's own side; burning upwards, panic, the roll, out, char; crushed
  to death; thrown by a charge; severed by a sword, the part at rest bleeding, the head, a blast; the
  costs; the parts, stumps, circles and the unseen drawn); destruction, wounds, anatomy, magic,
  zoneMagic, skills, senses, combat, throws, dogScent, nightSight, gravityZones, timeZones, dragon,
  tactics, takedown, archetypes, focus, bodyWeather, bodyWeatherFig, playerView, gunSound,
  soundphysics, fixes, nightLight, drawCalls, perfTiers, frameCost, scenes as before.
- **In a browser** (2026-12-02, one headless GPU Chrome, `dojo`; captures in
  %TEMP%\claude\bodyCombat-shots): the unseen man walking along the brick wall: the bricks behind his
  outline bent and rippling, he himself not drawn (`r4-unseen-moving.png`, `r6-unseen-moving.png`); the
  targeting circle (crisp orange ring, the dashed ring, the cross) and two cast areas with their flowing
  fluid edge, one climbing the terrace's side (`r8-spell-circle-and-areas.png`); a man alight running,
  the flames off his legs and hips (`r8-burning-run.png`), then rolling (`r9-burning-roll-1.png`), out
  after 3 rolls and up; a forearm cut off lying in its blood, the stump on his figure (`r3-severed.png`,
  `r2-severed-part.png`); a man thrown up and back by a 3 MJ charge a metre off, limp in the air
  (`blast-thrown-air.png`); the dizzy and blinded player's view (the picture doubled and blurred,
  `senses-flashbang-dizzy.png`) and the dust's haze (`senses-dust.png`, through the post pass with the
  editor's camera). Found and fixed there: the discs faced down (culled from above); a guard's own clip
  for the roll (render/enemies.js now plays `e.anim` while `e.bodyCtl`); the shimmer made twice as strong;
  the char quicker. The frame on this laptop ~40–75 ms with or without it (the scene's). The shader
  programs all linked.
- **Left**: the char does not show on the soldier's uniform in the browser (his weather masks' mud
  channel did not reach those clothes: checked by eye only); a running man's flames are left behind him
  (the flames are the world's particles, not carried with him); the severed part is a simple limb of its clothes' colour (not the figure's own skinned
  mesh cut off); a crushed figure is squashed by its bones, not deformed by the blow's shape; the roll is
  the side roll clip on flat ground; the dust cloud is not drawn of its own (the blast's debris puffs
  are what is seen), and the sandstorm's dust is the sand's flux, not a dust field in the air; you are not
  shown your own shimmer; the unseen without the post pass (the low tiers) are hidden still and seen
  running; the AI does not shield its eyes from a flash or put on goggles in a storm.

## Phase DG — Crews and groups by their skills, ships damaged piece by piece

**Status: built 2026-12-02 (branch `crewsShips`); node-tested; seen in a browser (below).**
The requests (user, 2026-12-01 and 2026-12-02; docs/TODO.md items 4 and 6): "ships, tanks and other
vehicles have a crew whose skills matter: gunner, driver, helmsman, loader; a ship has gear and a load
(cargo, powder, shot) that weigh and burn; fire arrows on a crew, a burning deck"; "a group assigns its
members to positions by their skills (the archer with fire arrows, the best driver at the wheel, the
medic), and a group's own skills shape its tactics"; "learning by training at a place (a training camp, a
school, a master), unlocking nodes of the tree"; "under fire, or suspecting a threat, a squad secures the
area (covering arcs, checking) before mounting"; and boats and vehicles damaged piece by piece: "a breach
takes on water (the boat lists, settles and can sink); fire on the deck spreads and burns through; masts
and spars break (a shot, a blast, a storm, too much sail in a gale), falling with their rigging; ropes
snap: cut by a blade, an arrow or a shot, or by overload; a cut stay or sheet lets its mast or sail go;
sails tear and split, get holes, and catch fire; speed, steering and heeling follow what is left. Vehicles
likewise: wheels, tracks, engine and steering damaged piece by piece."

Built on what was there: the frigate and her crew (BC), the sea battle's damage and fires (BI:
src/ship/shipDamage.js, shipFire.js), the docks' repairs (BL), the tank crew (AP: ai/tankCrew.js), the
skill trees (ai/skills.js, ai/squadSkills.js: CS), the groups (ai/groups.js), the Story (AA), getting in
by a clip (DA: sim/boarding.js, ai/squadVehicle.js), a crash's harm (sim/suvParts.js) and the hit zones
(sim/ordnance.js).

- **Crews by their skills** ([ai/crewSkills.js](../../../src/ai/crewSkills.js); [people-and-ai.md](../../engine/people-and-ai.md#crews-and-groups-by-their-skills-training-securing-a-vehicle-plan3-dg)):
  two new disciplines in the tree (⚓ *Crew posts*: helm, seamanship, gunnery, loading, tank driving,
  command, damage control, the fire party; 🏹 *Archery*: the bow, fire arrows, volleys); a man's skill at
  a post from his tree and level (`postSkill`); posts filled by skill (`assignPosts`); × on a job's time
  and a lay's scatter (`timeK`, `errK`; a regular 1×; an unrated man as before). A tank's loader on its
  reload, its gunner on its lay (`crewOf`, ai/tankCrew.js, sim/tankDynamics.js); the best at the wheel
  takes it (ai/vehicles.js `assignSeats`); a ship's crew rated (`rateCrew`, the frigate's *Her crew's
  skill*): her helm (`ship.helmK`), her gangs on the sails (`ship.sailK`), her gun crews put in their
  places and drilled by skill (src/ship/crew.js GunCrew), her carpenter's party, her fire party.
- **A ship's gear and load** (src/ship/shipParts.js `F.load`; the frigate's *Her cargo*, *Powder*, *Round
  shot*): they weigh her down (120 t of grain: 0.26 m deeper), each gun fired takes its charge and ball,
  an unsecured cargo shifts to her low side; a cargo that burns feeds a fire on her gun deck; her
  magazine blows up only with powder in it, with its energy.
- **Fire arrows on a crew, a burning deck** (`arrowAboard`, from src/ship/frigateWorld.js
  missileHitsHer): into a sail (alight), a line (cut), a man (struck, burning, a fire at his feet), her
  deck (a fire); her deck's fires spread downwind and burn through to the gun deck.
- **Groups use the skill trees** (`groupTactics`, ai/agents.js `squadFromAgents`): its members at their
  posts by skill (the driver, the medic, the fire archers, a marksman: `m.post`, kept in the scene), and
  its style from its skills (*fire*, *standoff*, *assault*, *steady*) setting its aggression and morale.
- **Skills gained in the Story** ([ai/training.js](../../../src/ai/training.js)): a training camp, a school, a
  master teach their disciplines to a tier; staying there he learns node by node (its cost × 40 s);
  `skillLearnt` / `trainingDone` events; the Story's action `{ train: { place, nodes?, … } }`
  (story/runner.js), an edge waiting for `{ event: 'skillLearnt', match: { node } }`.
- **Securing a vehicle before getting in** (ai/squadVehicle.js, the phase *secure*): suspecting a threat,
  or under one and not falling back, the ring round it covering every arc, a man (two) round it looking
  under it and in at the door, "Vehicle clear!", then the boarding as before; a hostile at it: "Contact at
  the vehicle!", given up. The scene *secureVehicle*.
- **Ships damaged piece by piece** ([src/ship/shipParts.js](../../../src/ship/shipParts.js); [vehicles.md](../../engine/vehicles.md#damaged-piece-by-piece-ships-and-vehicles-plan3-dg)):
  her lines one by one (parted by a ball within 0.35 m, a blade, an arrow, fire, overload over their
  breaking strength: a sheet gone the sail flogs, a halyard the sail comes down, shrouds and stays her
  mast held the less); her masts by the load on them against what holds them (too much sail in a gale
  blows her topgallants out; her weather shrouds shot away, the mainmast goes in a 14 m/s breeze; a
  heavy blast at its foot: `blastAboard`), over
  the side to leeward, falling with their yards and sails, the wreckage alongside heeling her and
  dragging her round until her men cut it away; sails split in a breeze, blow out, burn (up to the sail
  over it, scraps onto her deck, its lines burnt through); her rudder struck (it goes over only so far);
  the hull's breach as before (she lists to it, settles, founders), her carpenter's party plugging holes
  and splicing lines at sea. Speed (each sail's `keep`), steering (`rudderK`) and heel (`partLoads`)
  follow what is left. Drawn by [render/shipWreckage.js](../../../src/render/shipWreckage.js): a mast
  falling and lying alongside, a sail burning, a parted line hanging.
- **Vehicles piece by piece** ([sim/vehicleParts.js](../../../src/sim/vehicleParts.js)): each hit finds the part it struck
  (`partAt`): a tyre flat or a wheel broken (it pulls, drags, slower), a tank's track thrown (it only
  slews round it), the engine (its power falls), the steering (sluggish, then jammed); whoever drives
  feels it (sim/suvParts.js `wreckInput`).
- **Costs** (node): her parts ~0.05–0.13 ms a step (the first ~1 ms); `shipPosts` 1.5–3 ms every 5 s (a
  rated crew only); `crewOf` ~13 µs every 2 s a vehicle; training ~1.5 µs a trainee a frame; the secure
  phase a few distances a step. The frigate's own step under way 3–12 ms as before. In the browser (medium, the sea battle, one frigate at sea, her parts and their drawing on): her parts 0.5 ms a step on average (the browser's clock, coarser; the first ~34 ms with the index built), the frame 42 ms median (60 max) with a mast down and six sails burning.
- **Tests**: [test/crewsShips.test.js](../../../test/crewsShips.test.js) (17: the posts and the trees, a
  group's posts and style, the seats; a tank's and a ship's crews by skill; training and the Story;
  securing a vehicle, contact; lines parted by shot, flogging, a halyard; a mast broken by its load, the
  wreckage, cut away; a gale; a sail burning; fire arrows, a deck fire spreading and burning through; a blast in her rig; a
  breach, the rudder; the load and the magazine; vehicles part by part; a parted line drawn; costs);
  skills, squadSkills, squadVehicle, tankCrew, groups, agents, story, retreat, retreatRadio, frigate,
  frigateSeaDamage, frigateBattle, frigateTactics, frigateBoarding, frigateCrew, frigateGunnery, frigateGuns,
  frigateUnderWay, frigateWorld, frigateSails, frigatePilot, frigateFx, kraken, shipyard, suvParts, crashDamage,
  carCrash, armourRange, inspectVehicles, vehiclesCore, boatFire, introMovie, scenes as before (all pass; the intro's
  storm with all sail set blows her topgallants out now, her masts hold; a man aloft on the crosstrees when she was
  abandoned no longer throws: src/ship/crew.js aloftIdlePose).
- **In a browser** (2026-12-02, one headless GPU Chrome, medium; captures in %TEMP%claudecrewsShips): the sea
  battle's frigate with a veteran crew (`ds-1-crew-at-quarters.png`, `ds-1b-crew-on-deck.png`: her helmsman
  picked, ×1.3 at the helm, ×1.22 on the sails), holed five times under her waterline: 162 m³ in her in 45 s,
  heeled 6.6° (`ds-2-holed-listing-from-ahead.png`, `ds-2b-holed-side.png`); her mainmast going over the side
  (`ds-3-mast-falling.png`), down with her fore sails burning, the fire going up her foremast and out on her
  headsails (`ds-4-mast-down-sails-burning.png`), the wreck alongside on its shrouds (`ds-5-wreck-alongside.png`);
  the *secureVehicle* scene: the ring round the jeep with "Secure the vehicle! Covering arcs!"
  (`sv-1-arcs.png`, `sv-2-checking.png`), a man going round it (`sv-3-checking-more.png`), "Vehicle clear!", the
  best driver in first (`sv-4-boarding.png`). Found there and fixed: the pennant and the ensign hung in the air
  over a lost main or mizzen (render/frigate.js waveFlags: gone with their mast); the fallen mast's yards were
  not drawn.
- **Left**:
  - A topmast over-pressed blows its sails out; it does not carry away on its own (a mast that breaks
    goes whole, its stump left: the drawing has no topmast of its own to drop).
  - The wreckage alongside is a weight and a drag, not a body in the water; its rags are drawn as
    panels, not cloth.
  - A man struck by a fire arrow carries `m.burning` and starts a fire at his feet; his body burning is
    bodyFire's (branch `bodyCombat`), not drawn here.
  - Only the frigate is damaged piece by piece; the small boats (sim/boats.js) keep their own holes.
  - Groups' styles set aggression and morale; no new tactic of their own (a fire archers' opening volley
    is their aggression, not a drill).
  - The Story editor has no form for the training action yet (it is written in the action's JSON).

## Phase DH — the editor's files: new, open, save as, bake; scenes as data

**Status: built 2026-12-02 (branch `sceneFiles`); node-tested; seen in a browser (below).**
The request (user, 2026-12-02; docs/TODO.md item 7): "New, Open, Save, Save as for a scene: the scene,
its objects, agents, terrain, weather, stories, clips and sounds saved as data, not code; Bake:
precompute what a scene needs to start fast into its file; the scenes in code become example files
loaded by the editor, using only the engine, objects and sounds; a scene file can be opened to edit,
played as a movie or played as an environment."
([editor-and-tools.md](../../engine/editor-and-tools.md#projects-and-scene-files-new-open-save-save-as-bake-plan3-dh-ep))

- **The format** (editor/sceneFile.js): one JSON file, `<name>.scene.json`: `{ format: 'fireSim.scene',
  version: 1, id?, name, description, start: { as: 'environment' | 'movie' | 'edit', walk?, zone? },
  scene: { … }, library?: { agents, groups, stories, clips, partClips, animSets }, bake?: { file,
  version, keys } }`. `scene` is the description src/scenarios.js always had (world, weather,
  timeScale, view, objects or zones and places; terrain brush layers, film cameras, the movie, groups
  with their definitions are all in it already). A variant of another file (`base` + `at`: its place,
  weather, camera, walk start) stands for the old scenario keys that are a place of a world now. An
  old Export JSON (a bare scene) opens as version 1. One file, not a folder or zip: the scenes need no
  assets of their own (models are the engine's, imported models live in the model library, a clip's
  imported audio is a data URL in its clip); the bake goes beside it (`<name>.bake`) because it is
  binary, large, and made again from the file.
- **The library a file takes with it** (`pickLibrary` / `mergeLibrary`): the agents and groups it names
  (and the agents those groups name), the stories with a node of this scene, the clip libraries
  edited (custom clips with their sound cues, part clips, anim sets); opened, they are merged into
  the editor's (an entry of the same name or id replaced).
- **The File menu** (editor/fileMenu.js, in 🌍 Scene ▾): New, Open… (Ctrl+O; the browser's open dialog
  where it has one, else a file input; a .bake chosen with it is used; drag and drop on the page),
  Open example ▸ (public/scenes/index.json), Save (Ctrl+S: written into the file it came from through
  the File System Access handle; else Save as), Save as… (Ctrl+Shift+S: the save dialog, else a
  download through ui/saveFile.js), Bake / Bake every place / Save bake as…, *Starts as* (a place —
  walking in it or not —, its movie, to edit) with ▶ to play it each way now. A • before the scene's
  name in the bar when it changed (set by every undo step; the text compared before asking); New,
  Open and the examples ask *Save / Don't save / Cancel*. Examples and files opened by address are
  never written back (Save on one is Save as). `?scene=<id or address>&as=…&walk=1` opens a file at
  the page's start.
- **Bake** (sim/bake.js): per place (the start place, or every place of a world), its world built as
  createSimulation builds it, with the drivers' map of its ground (ai/carDriver.js navGrid, unless a
  door starts open), kept as its snapshot (sim/snapshot.js snapshotGraph; read back by the new
  `readGraph`: new objects, each buffer unpacked once, a sparse buffer of zeros left as the zeros a new
  buffer is). Keyed by what a build depends on (`bakeKey`: the place's world and voxel size, its objects'
  parameters with their defaults, `within`, the starting air temperature, and `BAKE_VERSION`): an edit,
  the quality setting's finer voxels, another air temperature or another engine version make it stale,
  and the place is built as ever. main.js `load` and `zoneSim` take a baked place from the open
  scene's `BakeStore`; a restart starts from it too while nothing changed (a running sky clock that
  has moved the air temperature counts as a change). Kept in this browser
  (IndexedDB `fire-bakes`, by the start place's key, the last 6), and as a gzipped `.bake` file.
  Not baked: the renderer's meshes (made from the world in the page, the surface in its worker),
  lighting (none precomputed in this engine; the PBR textures have their own cache), the simulation's
  start (fires lit, the air settled).
- **The scenes as data** (scripts/scenes.mjs `export | check | bake | list`): all 51 scenes of
  src/scenarios.js are pure data once built (no functions, no classes: checked), so each is written as
  a file; the 36 old keys as variant files; public/scenes/ (1.8 MB, index.json lists them). The editor's
  examples open from these files (from the code only where they cannot be fetched). `check` (and the
  test) say when a scene changed in code and its file did not.

**What stays in code, and why:** no scene needs code of its own to play: the 51 scenes are written as
data, and the behaviour they show comes from the engine's models and systems, never a scene key. What
is still code is the *authoring* of the large ones: src/fantasyWorld.js, src/portCity.js (its 131
places), src/campIsland.js, src/heliBattle.js, src/intro/introScene.js, src/office/officeScene.js and the
lap films (cinema/routeFilm.js) generate their data with loops and helpers; the files hold the result.
Editing those scenes as files (and dropping their generators) needs no new engine feature, only the
decision to make the files the source (the films' scripts, src/intro/ and src/office/officeFilm.js,
are code the movie runs: a generic data 'script' block for them is the feature that would be needed).

**Tests** (test/sceneFiles.test.js, 12): a file written and read back the same, saved twice the same
text; what the page adds not saved; old exports open, bad files refused; how a file starts; the
library picked and merged; a baked place the same world as a build and the same run of the
simulation; stale after an object moved, finer voxels, another air temperature, another bake version;
gzipped and back; start place or every place; every example the same as its code scene, opened as the
code opens it (variants too), building the same voxels, people, animals, doors and heaters; the File
menu's unsaved changes, Save into its file, a file started as it says.

**Bake, measured** (node, the start place of each of the 49 scenes with a world: build + drivers' map
against a baked take): 8.8 s in all built, 1.4 s from bakes, ×6.4 (×2 the arena … ×16 the tank duel and
the helicopter battle; the carrier 572 → 47 ms, the dunes 680 → 45 ms). In the browser (headless Chrome, the carrier's flight deck opened from its file): the world built in 2221 ms, from its bake in 78 ms (×28; the bake made in 2.3 s, 31 MB); the whole open ~88 s either way in that headless run, held by the settle (the shader programs compiled, the figures' sculpt: up to 90 s), which a bake does not touch.

**Seen in a browser** (headless Chrome, captures in %TEMP%\claude\sceneFiles-work\shots\): squadRange opened from its file by `?scene=squadRange` (started as a place, as it says); the File menu (File · squadRange.scene.json, New … Bake, Starts as with ▶, In this browser, Examples); an object moved: *Save the changes…?* asked, Cancel kept it open; the file's text written and opened again: the same scene text, the same file text, 40 649 voxels and 18 objects both, not dirty; the carrier opened unbaked, baked, opened again from the bake (above); `temple` (a variant) opened from its file in the Fantasy world at the temple. A restart missed the bake there: the carrier's sky clock runs, the air temperature it starts at had moved (part of the key).

**Left:** the renderer's meshes and the drawn trees are not baked (the surface mesher and the scatter
run as the scene opens); a bake of every place of the Port city is large (hundreds of MB) and is read
whole; nothing shared between bakes of one world; the big worlds' generators are still code (above);
Save into the file it came from needs the File System Access API (Chrome, Edge): elsewhere Save downloads.

## Phase DJ — Scene looks fixed after the round-5 check

The look problems the round-5 browser check found (docs/TODO.md, its Known problems), each looked at
in headless GPU Chrome before and after (captures in %TEMP%\claude\sceneLook-work\shots\). Several had
fixes made on the night of the check and never seen; they were seen now, and the rest fixed here.

- **Water in the smooth surface** (render/worldSurface.js `waterTop`, render/view.js): a pond's or a
  lagoon's water voxels were meshed into the opaque world surface, a glossy blob under the water's
  sheet. The refraction showed its rounded top for the bed (the shakeLand pond's faceted shards), its
  sides stood over the bank (the armour range's pond), and it hid what grows under the water (the
  coral and kelp of the undersea grounds). Where the water is seen through (Graphics › Water
  reflections not off) the water open to the sky is now left out, as the cubes already did
  (render/voxels.js waterTops): the bed and the banks are meshed and drawn through the sheet. The
  sheet's edge against the bank is seen through (render/waterSurface.js `aIWE`): its columns' square
  steps no longer stand over the bank's smoothed slope.
- **A pane drawn on its own faces** (render/mesher.js `fmat`, render/worldSurface.js `paneByFace`): a
  triangle's layers came from its corners, each the material most of the voxels round it are; on the
  city's 1 m grid a window two panes wide had all-glass corners round its middle and the triangles'
  diagonals carried the glass a metre past its frame (the blue blotches), and the house's panes had
  wavy edges. A quad of the surface is one voxel's face: each triangle now knows its face's voxel, a
  pane's faces are glass and no wall's face is.
- **The entrance canopies** (render/cityProps.js): their fascia and rods were brushed steel (metalness
  0.6) and mirrored the dusk: a dark bar. A matt light paint now.
- **The underwater charge** (render/cetaceans.js, render/shakeFx.js): the spray's mist was lit at the
  sun's 1.2 over the sky's light, past the bloom's threshold, and the plume's 320 puffs up to 10 m piled
  into one glowing cloud. The mist is lit no brighter than 0.8; the puffs fewer and smaller, the base
  surge thinner; the dome streaked spray, greyer at its foot (`domeStreaks`).
- **The crag's holds** (render/climbRock.js `rockWarp`): warped a few centimetres into lumps and flakes
  of the rock (the relief and the scanned rock were already there); where they are is the model's.
- **The winter yard's edge** (render/snow.js `SNOW_LIP`): the snow's mesh reaches 0.3 m over the land
  round the box; at the edge the ground's side under the snow showed as a thin dotted dark line.
- **Seen, fixed before** (the round-5 night's commits): the range's grass green (a sward's moisture not
  a wet sheen), the tank field's edge trees with their trunks, the house's shadowed walls grey-white
  under its roof, the seaSpray view with no seam, the knights' great helm, and their kit see-through
  in the x-ray and the echo. The seaSpray launch capsizing with seamanship off is the physics as meant
  (lying ahull, beam-on to breaking seas far over her beam, no one bailing).

**Tests:** test/worldSurface.test.js (a window two voxels wide: every triangle on it all glass, none
on the wall round it; the water left out of the surface when seen through, the bed drawn),
test/edgeSnow.test.js (the snow's lip), test/sceneLook.test.js (a pond sheet's edge corners and its
shader, the mist's cap and the plume's puffs, the dome's streaks, the canopy's paint, the holds'
warp bounded).

**Measured** (node): leaving the water out costs one pass over the columns when the voxels or the ice
change (`waterTops`); `paneByFace` one pass over a chunk's triangles as it is meshed; the sheet's
edge one texture read a fragment of water; the crag's face mesh is built once, the warp adding about
half its build time. Nothing a frame.

**Left:** (the carrier's markings a decal now: [DS](plan3-do-dz.md#phase-ds--leftovers-of-didq)) The carrier's deck from the overview stays soft at medium (its painted lines are voxel
colours spread over a metre at the far mesh's 1 m: crisp markings want a decal texture); the crag is
still a tilted slab with its holds in even rows (the model's); the winter yard's land round it drawn
with a blotchier snow than the yard's, and its shadows on the snow a very dark brown at sunrise; the
seaSpray causeway's foam in hard squares; the range's grass strips show a faint grid.

## Phase DI — Open points and logic bugs after DH

**Status: Done (2026-12-02, branch `openFixes`); node-tested; the tank's lap, the movie, the save dialog,
Groups and the sculpt seen in a browser (captures in %TEMP%\claude\openFixes-work\shots\).** The request (2026-12-02):
the open points and logic bugs of docs/TODO.md's known problems, each to its cause, fixed and tested.

- **The tank and the pond** (armour range; ai/carDriver.js, sim/shake.js, sim/tankCrush.js): the
  drivers' map read grass from the floor up (the range's meadow laid in the ground layer) as no
  ground, every cell no way. In node no route was ever planned (the tank drove its lap blind, straight
  through the pond); in the browser it reached a waypoint a little further on, in the soil firing
  lane, planned from there (the meadow out of reach: legs given up, the pond's leg a 9-point route to
  the lane's edge) and stuck, and a tank never counted as stuck (`car.running`, which a tank has not),
  so it stood there for good. Now turf from the floor up is ground, water a surface over its bed
  (`G.depth`), passable up to the vehicle's wading depth (`wadeDepth`: tank 1.2 m, truck 0.75, jeep and
  SUV 0.5, car 0.3, bike 0.25), a tank counts as stuck, backs on its brake and straight, and slows to
  pivot when facing well off its way (it had swung onto the brick wall's end). The tank's own hull
  over the water hid it from its wading check (`waterAt(w, x, z, under)`: its first pass read 0 m).
  The lap goes straight ('ram') over the crates and the sapling and through the pond by a waypoint
  in its middle (a route planned over the ground skirts what it is meant to crush, and the water).
  Seen in the browser: four laps in two minutes, through the pond each time (0.93 m deep at most),
  never standing still (tank-wading.png).
- **Groups** (editor.js `placeGroup`): the panel showed the World because the group was selected after
  the rebuild; selected before it since 02baf1e5 (after the round-5 check). Seen now: placed, the
  panel is the group's ("1. Group …").
- **Play as movie**: `?scene=suvTrack&as=movie` starts the lap's film once the scene has settled (~60 s
  headless), and the File menu's ▶ on *Its movie played* plays it; nothing to fix. The restyled *Save
  the changes…?* dialog captured.
- **The Story's training action** (story/storyPage.js, ai/training.js `trainForm` / `trainOfForm`):
  *Then train*: the place, who, where, within, disciplines, the nodes he came for, the master.
- **Sculpt after a build switch** (woman → average, then a hairstyle or a beard): fixed in node by
  branch `bodyWeather` (PLAN3 DB); seen in the browser now (below).
- **Terrain** (models/terrain.js): a raised taken-over column was laid from its new top down as deep as
  it was: it came up whole and left a void under it, the ground under the docks' house's floor gone
  and the raised ground against it. It is laid to its bottom as taken over now.
- **Wet wood** (sim/simulation.js `moistureDamping`): a bulk fuel wetter than its tables' moisture
  burns × (1 + 1.44 m0) / (1 + 1.44 mo) (its heat of gasification, ~1.8 MJ/kg, and its water's,
  2.59 MJ/kg); the water in what burns boils off with the surface's heat. A soaked block with its skin
  lit had burnt as a seasoned one (0.423 against 0.424).
- **The car's cabin** (sim/carWinter.js): a thermostat: the heater's air blended to hold the set point
  (21 °C, `params.cabinT`), 8 °C warmer while the screen is not clear. It had gone on to 45 °C.
- **surveilPost** (src/surveilScene.js, sim/lights.js, ai/squad.js): the guard at the monitors was
  spread 4 m over the office's west wall, walked it outside and had the team in his torch at 36 m in
  the 4th second. Kept inside, his room was dark to him (a flood light counted only as its beam), his
  light went on and the team saw it through the window at 40 m in the first second. A flood light
  under a ceiling lights its room now, a man where it is lit keeps his light off, and the team comes
  from the south-east, out of the window's sight: first contact at ~18 s or later.
- **Tests that failed on some seeds**: the dolphins' pod (a leap begun as the pod turned about went the
  old way: a leap only along the pod's heading), the whale and the fox (seeded), the catacomb door
  (the test waits up to four minutes for one opened and one closed).

Tests: test/armourRange.test.js (the range as a driver sees it), test/physics.test.js (soaked wood),
test/carWinter.test.js (the set point), test/surveil.test.js (surveilPost), test/terrainTakeover.test.js
(a raise over a house), test/crewsShips.test.js (the training form), test/dolphins.test.js,
test/animalsHerds.test.js, test/fixes.test.js. Scene files re-exported: armourRange, surveilPost.

Left: (tried in [DS](plan3-do-dz.md#phase-ds--leftovers-of-didq), not changed) the wet boat (test/vehicleBody.test.js, failing on the base too: the two-node model has no
drying front, so a wet hull's lit skin spreads nearly as a dry one's: 0.48 of the dry boat's burning
voxels, 0.33 of its heat); a lap's legs planned round what it would crush unless marked 'ram'; the
sculpt's skinny neck and the woman's neck seam not looked at.

## Phase DK — skyValley: a steady image under a moving camera, snow lying over the land and the trees

The user's check of skyValley (docs/TODO.md, Known problems): moving the camera changed the light and
made parts of the scene partly disappear; the eternal snow on the west hill's top was a blocky map,
not snow lying over the land and the trees. Reproduced in headless GPU Chrome along a camera path
(dolly in to the hill, round it, a pan along the valley; captures in %TEMP%\claude\skyValley-work\shots\,
`before-*` and `after*-*`), the state logged at each step.

**The causes of the changing image, and their fixes:**

- **The sun's shadow map shrank with the camera's distance** (render/view.js `fitShadows`): fitted at
  dist × 1.3 + 10 m round the camera's target, every frame. Dollying in from the scene's view the map
  went from 135 m to 37 m across: its texels changed every frame (the shadows' edges swam) and what lay
  beyond it lost its shadows (the far hill, the trees across the valley lit bright as the camera came
  down, dark again going up). Now `shadowFit`: where the whole world fits the map at a texel of at most
  0.16 of a voxel (skyValley, 1 m voxels, 2048: 0.15 m) the map covers all of it and stays put; elsewhere
  its size goes in steps of √2 from the world's, grown at once when the view needs more, shrunk only
  when well over a step too big (no flicker at a step's edge). The texel snapping stays.
- **The crowns' shadows went off at 45 m** (render/trees.js `lod`): a tree's leaves cast their shadow
  only within 45 m of the camera, with no room either way. Coming and going past it the ground under the
  trees went from shaded to lit. Now within the tier's `leafShadow` (render/quality.js: 220 / 150 / 90 /
  45 / 30 m) and the sun's map (`shadowReach`; all of it when the map is the whole world), a tenth
  further before it goes. The crowns' level of detail (`leafShare`, its steps of √2) has the same tenth
  either way: a camera at a step's edge flickered the crown.
- **The far ground rose and fell with the level of detail** (render/worldSurface.js, render/mesher.js
  `snapToGround`): beyond `lodNear` the chunks are meshed from 2³-voxel samples, each solid if any of its
  voxels is: the ground stood up to a voxel higher than the fine mesh, at 1 m voxels a metre. As the
  camera came and went the hills' tops rose and sank, what lies on the fine ground (the snow, the grass,
  the puddles) sank under them in squares (the snow's "blocky map" far off), and the seams with the fine
  chunks showed as dark ledges and slits of sky. The coarse ground facing up is now laid on the fine
  ground's height (bilinear between its columns, 4 % of a voxel under it so the fine chunk wins where they
  overlap).
- **Batched trees culled early** (render/trees.js TreeBatch): their bounds had 1.5 m for the wind, but far
  off the leaf cards grow to 2.5 × (a 2.8 m card to 7 m): a crown at the frame's edge was culled while its
  cards still reached in. The bounds now take all the cards (not the share drawn when they were made) and
  the grown cards' reach.
- Looked at and not the cause: exposure (fixed at 1 by day, no eye adaptation in the editor's view), the
  cloud shadows and the sky's light (world-space, re-made only when the sky changes), the fog (the
  valley's bank is a volume in the post; the scene's fog changes with the eye only without it).

**The snow lying** (sim/snow.js, render/snow.js, render/trees.js, render/grassFur.js,
render/groundCover.js; skyValley in src/scenarios.js):

- A terrain's snowfields and eternal snow were taken column by column: metre squares, the area's
  outline in steps. `spreadSnow`: spread past the edge (dilated, blurred: full to ~2.5 m inside, nothing
  7.5 m beyond), bilinear between the columns, thinned in patches where less than full (value noise);
  only over the ground (a cleared road through a snowfield, a roof, keep what they were given).
- `lieOf`: less on steep faces (from ~35°, a tenth at ~60°); with a wind over 2 m/s less on the faces
  turned to it, more in their lee (± ~40 % on a 1:2 slope), for what lies at the start and what falls.
- A tree's wood held the snow: it lay on the top bough's voxels, a white sheet in the air over the crown
  with the ground bare under it. The trunk and boughs (bark, dead wood; a kind's wood where a tree owns
  it) are passed like the leaves now; under the crown the shelter is blurred over the columns round it
  (it was a mosaic of metre squares).
- It stood on its own bed (the ground's ramps), not on the drawn ground: on the hill's smoothed top a
  metre over it, a white table with its edge in the air; on a slope ~0.7 m under it, sunk into the ground. `drawBed`: the world's surface drawn from above
  into a height map (only the surface's meshes, on their own layer; again when a batch is rebuilt, at
  most twice a second); each vertex stands on it, eased back to its own bed where the two differ by more
  than three voxels. A step of a voxel or two in the ground is joined (its holes in crosses where the
  terraces' ramps cross are gone).
- The look: the wind's ripples, drifts and grain in its light near by, glints of single crystals in the
  sun (a facet each, seen from one place and not the next), the light through it to the shaded side
  (blue), greyer where thin. The crowns and boughs over snowy ground carry it on their upper faces
  (render/snow.js `SNOW_MAP`, read where each card and segment stands; the scene's whole share of snow
  before: a snowy hilltop in a summer valley left its trees green); the grass, its fur and the ground
  cover are not drawn under it (a few tips through where thin).
- skyValley's west hill: eternal snow (models/terrainCharacter.js) above a ragged snow line 6.5 m up
  in place of a flat-edged snow patch; its cold zone's snow falls on it.

**Tests:** test/steadyView.test.js (the shadow's fit: the whole valley at any distance, a dolly in
and out in a few steps, no flicker standing at a step; a coarse chunk's ground laid on the fine; the
leaves' shadow by tier), test/snowLie.test.js (skyValley's snow on the hill's top and not in the valley,
none on a tree's wood and less under a crown, its edge soft over metres and varying within a column,
less on steep faces and more in the lee, a winter yard as deep as before). Run: snowLie, steadyView,
edgeSnow, qualityTiers, perfTiers, lod, snowDrift, carWinter, hail, groundCover, trees, foliage,
terrain, terrainCharacter, terrainMode, terrainRebuild, terrainTakeover, winterRoad, worldSurface,
scenes, sceneFiles, cloudsSky, pbrLook.

**Measured:** headless GPU Chrome on the laptop, skyValley at high (frames ~90-100 ms there, swinging):
the whole valley's shadow map against the fitted one, alternated twice at the scene's view and at the hill:
92 / 89 / 89 / 91 and 95 / 99 / 99 / 94 ms medians, no difference over the noise. The snow's bed: 1.3 ms a
redraw (800 × 600), only when a batch of the surface is built again, at most twice a second. In node:
`snapToGround` 0.3 ms a coarse chunk as it lands (its meshing ~100 ms, in the workers); the snow's layout
145 ms for skyValley's 480 000 cells when what it lies on changes, `lieOf` 40 ms of it; `spreadSnow` once at
the start (60 ms skyValley, 184 ms the winter pass). A frame: five reads of the bed a snow vertex (its
normal), the relief's noise and a glint a snow fragment near by, one read of the snow a leaf card, bough
segment or grass card (vertex).

**Left:** (in [DS](plan3-do-dz.md#phase-ds--leftovers-of-didq): the snow's albedo, its relief far off, the frozen ground grey; far snow still bright) Far off the snow is a flat white (its shading clipped in the tone mapping under a high sun:
an albedo or exposure for snow scenes); under its thin patches near the snow line the eternal snow's frozen
soil is dark brown, its edge with the grass in column steps; a few slits remain where the ground steps more
than two voxels; the world box's edge shows as a pale line against the land round it, and the east hill's
ground-cover tufts look like dark pits (both older); not measured on the laptop's own GPU at medium.

## Phase DL — The dunes' sand and shore as one, the rain yard's pond and puddle

(Branch `waterSand`; the user's check of 2026-12-02, docs/TODO.md "Known problems": dunes and rainyYard.)

- **The shoreline** (render/oceanShore.js `SWASH_GLSL`, sim/seaState.js `swashAt`, render/ocean.js,
  render/waterSurface.js): the breaking wave and the wash running up the sand were two separate
  effects: the sea's shore wave on its own phase (the travel time to the shore), and a swash painted on
  the sand on a 7 s cycle of its own, wandering by noise, never meeting the sea's surface (a straight
  line where the two met). Now one surface: the wave count u = (time to the shore + t) / Tp (+ a
  wander along the shore, the same on the sea and the sand); the crest reaching the waterline starts
  the swash; its front runs up fast, back slower and under the still level (the run-down), its reach
  by the wave's own height (the groups, which the sea's wave has too) and in lobes. The sea's own
  surface is lifted onto the sand under the sheet (the ground's height over the sea in the depth map's
  fourth channel, the terraces smoothed: `groundElevation`) and cut at its ragged front; the bore's
  foam is carried up and back on it, a lacy band at its front; the sand it leaves glossy and darker,
  matt again in seconds (`swLeft`), dark to about its highest reach.
- **The sea at the sides** ran in and vanished: the open sea's waves kept 12 % of their height on the
  sand at the waterline (`shoalFactor`'s floor, "the swash still moves"), so in the dunes' fresh
  breeze (Hs 1.7 m) the sea's plane was lifted ~0.2 m over the beach and dropped under it again: a
  flood that appeared and vanished instead of drawing back. Past the box's sides, where the beach is
  carried on (render/edgeGround.js `shoreSkirt`), the sea's floor fell away to deep water with full
  waves over the skirt's sand. The floor is gone at the waterline (none on the sand, full past half
  Hs of depth); past a carried-on side the sea's floor, the shore's wave and the swash go on as at the
  edge (`uSkirt`); the backwash draws the water back down the sand.
- **Blown sand** (render/sand.js `SandHaze`): in a strong wind a haze, not separate wisps: the density
  by the flux (`sandHazeOf`) carried downwind over the columns in the wind's order and thinning over
  metres, going on at its height off a crest (streamers over the slip face), drawn as layers up to a
  hand high in a fresh wind and ~1.8 m in a storm, streaked along the wind and running with it.
  Layers by the tier (render/quality.js `sandHaze`: 10/8/5/3/0).
- **The pond** (render/rainPuddles.js `puddleSheet`): the rain falling on it stands in the puddles'
  field a moment between two hand-offs to its voxels (sim/runoff.js `handOff`), and the puddles' sheet
  drew it in its columns' squares over the pond and its shelf, coming and going every second or two
  (browser probe) — the pond switching between that and its own smooth sheet. Not the
  camera's distance, the level-of-detail or the water's level (its voxels did not change: node and
  browser probes). Hiding the puddles' mesh steadied it; hiding the pond's showed the puddles'
  sheet on the pond's shelf (the bed's columns round its water) at its level, its refraction showing
  the shelf's terraces over the pond's edge, as 67 to 92 of the margin's columns filled and drained.
  The pond still switched after the first fix: a ring of the puddles' sheet in squares on its bank,
  12 cm over the water (64 to 82 columns at that level, coming and going). A sink's columns and its
  margin (within 3 columns, under 15 cm over its level: pondMargin) are the pond's and its bank's now,
  the rain there running into it, not drawn by the puddles; and the depth the puddles are drawn by
  eases down over 4 s (SHOWN_FALL), so a puddle there on and off stays drawn.
- **The puddle's ripples** (render/puddleWaves.js): the rain's rings were a pattern drawn over the
  sheet, cut off at its edge. Near the eye they are waves now: a field of 2.5 cm cells over a window
  of 8 m (the tier: `puddleWaves`), the wave equation at the ripples' speed, the dry edge a wall, the
  damping by the depth (γ = 2 + 2.5·10⁻⁵ / d²): they reflect off the edge and die out in the
  shallows; further off the rings fade as the water thins. (The first browser check found the
  waves drawn far too strong: a churned, glittering field; drawn at a quarter of that now, damped
  more, the window's edge faded over 1.5 m.)

Cost (the laptop, medium, headless Chrome): the shore runs at the frame rate it had (32 frames a
second looking along it; a few texture reads more a vertex and a fragment near the waterline only);
the haze 0-3 ms a frame in a gale (24.1 against 24.2 frames a second at 24 m/s, 28.3 against 31.6 at
14); the puddle's waves ~5 ms at first (an 8 m window, two steps a frame), within the noise after
cutting medium to a 4.8 m window and one step (20.4 against 18.9 frames a second).

Tests: test/swash.test.js (one wave one swash, the groups, the sheet and the drying, no waves on the
sand at the waterline, the simulation's wave count, the ground's height), test/sandHaze.test.js,
test/puddleWaves.test.js (reflection, the damping by depth, no sheet over a pond), test/seaState.test.js
and test/shoreWet.test.js updated.

Left: the swash's sheet a little coarse at grazing views far off (the sea's mesh, ~0.4 m); the
haze's layers can show as bands seen edge-on from inside a storm on the lowest tiers with haze (3
layers); senses.js stormDust still reads the flux, not the haze's field. Captures:
%TEMP%/claude/waterSand-work/shots (before-*, after1-*, after2-*, after3-*, r5-*).

## Phase DN — Showcase pitches and a Help section

(Branch `helpPages`; the user's request of 2026-12-03: *"Showcase panes should only pitch what they're
about; the how-to information should be moved to a help section, which can be reached from within the
showcase and the editor from navigation / a key shortcut (e.g. F1)."*)

- **The cards are pitches** (showcase.html): each of the 54 cards now has its title, one to three plain
  sentences of what you will see, its links (Watch, Walk in, Edit…) and **How to ▸** to its help topic.
  Everything else moved, word for word, into that topic: the detailed paragraphs ("What you'll see"),
  the keys and steps ("How to try it"), the links again, and the source files last. The cards have
  short ids (`#suvTrack`, `#crag`, `#editor-terrain`…), the same as their topics. The search still
  finds a card by anything in its help (the page fetches help.html and adds each topic's words).
- **The help** (help.html, src/ui/help.js): one topic shown at a time (`help.html#<topic>`; a section's
  id shows all of its), in a tree with the same pane and search as the showcase, now one module for
  both (src/ui/navPane.js, src/ui/navPane.css; `single` for the help). Sections: Start here (the help,
  the showcase, a scene's address options), Controls (walking, acting and fighting, weapons and tools,
  gear, the camera, vehicles and mounts, game keys, the gamepad, the game menu), The editor (at a
  glance, ▶ Play, ✎ Edit world, ⛰ Terrain, 🎬 Movie, scene files, the Rig, Groups, Objects, models,
  Story, the editor's keys; from docs/engine/editor-and-tools.md, the user's how-to only), then one
  topic per showcase card in the showcase's sections (the editor's cards are the editor's topics).
- **Controls from the bindings** (src/ui/helpControls.js): `<table data-controls="Move">` (a group),
  `data-actions="…"` (those actions), `data-pad="all"` (the gamepad) and `<kbd data-action="interact">`
  are filled from ui/settings.js ACTIONS and the player's own settings: a rebound key shows as it is,
  with its default beside it; the tables follow a change made in another tab.
- **Reachable everywhere** (src/ui/helpOverlay.js): the help opens over the page in a frame
  (`help.html?embed=1#topic`), so the showcase's warmed scene and the editor's world stay as they were;
  Esc, F1 or ✕ Close shuts it. **F1** is the new action `help` (Game group, rebindable); the scene
  information moved from F1 to **F2** (free everywhere; settings saved before keep working: their F1
  goes to the help and the information to F2, or to no key if the player had F2 on something else).
  In the editor F1 opens the mode's topic (`HELP_FOR_MODE`; the Movie's when its panel is up, the
  controls while walking); the top bar has **? Help** at the end of its top row. In the showcase F1
  opens the card in view; Help is in the header and at the top of the pane; a card's How to ▸ opens
  its topic over the cards (Ctrl+click: a tab of its own).
- **Links out of the help** go to the page under it (postMessage `help:link`): a scene opens in the
  showcase's own page (ui/showcaseHost.js `open`) or the editor's (main.js `openPage`); a link to a card
  scrolls the showcase to it; anything else opens in a tab. The showcase host leaves help links alone.

Tests: test/help.test.js (every card a pitch with its How to ▸ to a topic that exists; every topic
has what moved off its card; every link to a topic or a card exists; the controls tables match the
bindings and follow a rebind; F1 bound to the help alone, F2 to the information, no key or gamepad
button twice, old settings migrated; the overlay's open, links and Esc; the top bar's ? Help),
test/showcaseHost.test.js (help links not the host's).

## Phase DM — Glass and hail: light through glass, shards, hail as ice and its damage

The user's checks of rainyYard and hailstorm (docs/TODO.md, Known problems: the car windows drawn
smashed, the tree's fixed specks, the hail that looked like rain, no hail damage seen) and the glass
gallery (Next, item 8). Branch `glassHail`; captures in %TEMP%\claude\glassHail-work\shots\
(`before-*`, `after-*`).

**The car glass drawn smashed (rainyYard, hailstorm): one cause, the rain's beads.** In node the
cars' glass was whole (no `windscreen`, no burst side window, none of its glass voxels gone); in
the browser every pane was a milky, glittering web. The beads on the glass (render/glassRain.js) were
a 128-texel texture over its 0.4 m tile: a 1–2 mm bead a texel or two, its tilt clamped at the rim
(0/255), unfiltered at a distance, with a 45% grey wash and a third more cover over every bead. Now
512 texels, each bead's cap tilt smooth to its rim (0.8 there: a ~70° contact angle), the water
feathered over the rim's texel, mipmapped (at a distance the beads' mean: a faint sheen), clear water
(12% lighter at the top, 8% more cover). Cost: the texture painted 5 times a second (~1–3 ms in JS,
5,000 beads at most), 1 MB uploaded with its mips. In hailstorm a golf ball does star a windscreen
within the first half minute (sim/crashGlass.js `hailOnWindscreen`, unchanged): that is the hail's.

**The tree's fixed specks (rainyYard):** the dew beads on the leaves (render/trees.js: a fixed cell
pattern in each leaf's uv, white, glowing at 0.3) were on whenever the air was near saturation, and in
the rain it always is (rh 0.95): fixed white specks over the crowns. In the rain the leaves are now wet
through (a quarter darker, roughness down to ~0.3: the sky's sheen on them), beads only on still leaves
when it is not raining, and nothing glows but hoar frost's crystals; the grass likewise.

**Hail drawn as ice** (render/hail.js): white, milky balls with a darker clear rim, a little lumpy,
their sizes spread under the storm's (`hailShare`: 0.25–1 × hailSize, most smaller; as many stones as
keep the hail's mass, mean mass 0.17 of the biggest's), each at its own terminal velocity, stretched at
most 1.6× (a ball, not a streak); off a hard face half their speed back (concrete, paving, tiles, steel,
glass, planks), skittering on; lying, gathering and melting by the air (`HAIL_MELT`: 0.01 mm of radius a
second per °C, more in the sun), the oldest lying giving way to the falling. The tier's `hail` caps them
(5,000 / 3,500 / 2,200 / 1,200 / 600). Node: 2,500 stones (2,371 lying after 20 s of golf balls) 0.66 ms
a frame (0.26 ms once the lying stones' matrices were kept and copied; 3–5 ms in the headless browser
before that). The rattle was there (audio/sound.js `updateHail`).

**The hail's damage drawn:** the cars' dents (`c.dents`) as a height map over the plan
(render/hailDents.js, 256 × 128 texels, a smooth bowl each), the paint's normal and its clear coat's
tilted by its slope where the paint faces up: a golf ball's 7 mm dent a hand across is too small for the
body's vertices and plain in its reflections. Two bugs on the way: sim/hail.js `carAt` had the yaw's sine
the wrong way (a turned car's footprint mirrored), and sim/cars.js counted a struck car's knocks into
`c.dents` (now `c.knocks`), which the hail's list then could not take. Tiles cracked and panes chipped
but not broken: a starred `crack` decal where it struck, on the roof's slope (sim/hail.js `faceUp`; dark
on tiles, light in glass; render/blood.js); broken ones go as before (their voxels fall, the boards show).

**The light through the glass** (render/glassLight.js): each window's light (48 texels a metre:
float and tempered clear, frosted dimmed and blurred with a glow spilling round it, leaded quarries'
cames dark, stained glass's colours piece by piece, thick glass's caustic lines, a crazed pane milky;
its frame, bars and cames dark; 0 where a pane is broken) projected along the sun onto the floor
behind it, clipped to what the wall's reveal lets through, and laid on the shade the panes now cast
(render/windows.js) as × (1 + gain · L), by the sun's strength; it moves with the sun. A first try
multiplied the opening's own sunlit patch: in the browser that left dark rims where the reveal cut
the patch, and under the stained windows (their voxels let no sun through) only dark colours. Two
new glasses (models/window.js `frosted`, `thick`). The shafts follow the user's correction: seen
only where the air scatters, from what is in it there (`shaftAir`: fog, mist, rain, snow, smoke, a
sandstorm's or a blast's dust, and indoors a room's dust: a weather zone's new `dust`); none in clean
air. Then 6 or 10 additive slices between the glass and the floor (the beam tier), each the window's
light. Node: the gallery's eight windows laid in 0.1–0.5 ms four times a second; a window's texture
5–25 ms once and when a pane breaks. Browser (headless, the gallery): 0.2 ms an update.

**The gallery** (`glassGallery`): a still, dusty hall on a summer morning (10:30) behind the old wall,
its back and end walls and a roof, a dust zone (0.5) in it, a window of each kind (float, tempered,
laminated, frosted, leaded quarries, thick, the stained lancet, the rose); the panes break from 40 s.

**Hurt by glass, a shard as a mirror** (sim/glassHurt.js, each step after the windows): a falling shard
cuts whoever it falls through by ½mv² × its edge (float 1, stained 0.8, a tempered cube 0.15), less what
covers him there (cloth 0.6 J, gloves 3, boots and a helmet 40, plates 100) and the skin's 0.25 J: a cut
bleeds a little, past 2.5 J a wound (sim/wounds.js `glass`); walking over lying shards crunches (an
impact's sound, heard by the others), grinds them, cuts bare soles, and crawling the hands and knees; a
man trained to `mirrorPeek` without a mirror picks up a shard a hand across (`e.mirror = 'shard'`); you
pick one up with E and hold it out at 0.85 m with Z / X (walk/walk.js; what you see is your camera
moved out, not a mirrored image). **As a knife** (the user's addition): short (0.9 m), brittle (it snaps
on a plate 80%, the skull or ribs 30%, an arm 15%), its cut by its size (wounds `shard`), its back edge
cutting a bare hand a third of the stabs unless gloved or wrapped (a man wraps its grip after 4 s with no
one at him); a man without a knife who has learnt knife fighting fights with it (ai/soldier.js
`knifeFight` at `SHARD_REACH`, host.stab → `shardStab`); a man tied up saws through his rope with it (9 s).
Not built: you using a shard as a knife.

**Tests:** test/glassHail.test.js (8: the shard as a knife; the beads' texture; the hail's sizes, speeds, lying, bouncing,
cost; the dent map; dents, cracks on the hailstorm yard; cuts and a shard picked up under the gallery's
window; crunching and cutting underfoot, barefoot, shod and crawling; each glass's light and the shafts
by the air); hail, cars, carCrash, crashDamage, suvParts, carShape, windows, windowEntry, glassSight,
glassDrops, wounds, mirror, senses, melee, takedown, acts, soldier, foliage, trees, pbrLook, qualityTiers, sceneFiles pass.

**Seen in the browser** (headless GPU Chrome; %TEMP%\claude\glassHail-work\shots\): `before-rain-car*`
(the SUV's panes glittering white) and `after-rain-car*` (clear, beaded); `before-rain-tree*` (white specks
over the crown) and `after-rain-tree*` (wet, dark, no specks); `before-hail-*` (rain streaks, a stone or
two) and `after-hail-*`, `after2-hail-*` (white stones falling and lying on the grass and the cars, dents
glinting on the roof and bonnet: `after2-hail-roof-dents`); the gallery `after-gal-*` (the first,
multiplying try: dark rims, dark stained pools) and `after2-gal-*` (each glass its own patch: clear, the
quarries' lattice, the frosted glow, the bullseye's caustics, the stained pools; after the panes break,
the plain sun through the holes). Hail drawn: 1.1 ms a frame at 1,000 stones (low tier) in the headless
browser after the lying stones' matrices were cached (3–5 ms at ~2,000 before); the glass's light 0.2 ms
an update.

**Left:** (done in [DS](plan3-do-dz.md#phase-ds--leftovers-of-didq): the sheets round the cars, the player's shard as a knife and a mirror, hail on the side and rear windows, the shafts seen again; still left: a pane's crack decal a starred texture, not a hole) In hailstorm, after a minute or more of golf balls, translucent blue-grey sheets stand round
both cars (`after-hail-cars`, `after2-hail-cars-later`, not at 45 s: `probe-cars-45s`); the only
transparent mesh found near a car was its `car:glass`, and in node the first car loses four of its glass
voxels to stones that fall just outside the footprint `carAt` gives it (they break as plain glass): not
traced to the end. The player's shard shows the camera moved out, not a mirrored image; the player
cannot use a shard as a knife; a pane's crack decal is a starred texture, not a hole; hail does not break
side or rear windows; the shafts were raised once without a second look in the browser. Not reached: the
scene-look leftovers of DJ (the carrier's deck markings, the winter yard's dark shadows at sunrise, the
causeway's square foam, the range's grass grid).
