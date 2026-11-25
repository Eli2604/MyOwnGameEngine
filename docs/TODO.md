# To do: what is still missing

This is the one list of what the engine still lacks: the plan items not built yet, the known
shortfalls of what was built, and the open topics. What the engine does support is described in
[docs/engine](engine/README.md). Strike or move an item when it is decided or done.

## Open plan items

From [PLAN2](plans/PLAN2.md) all phases are built (J's harbour at work: its moving equipment is
not voxels, the hull does not sail, the gate and the rail spur are not served:
[PLAN2 phase J](plans/PLAN2.md#phase-j--the-harbour)).

From [PLAN3](plans/PLAN3.md):

- **BK — voyages, what is left**: you cannot answer the crews' talk (you hear it in the dialogue
  box); a boat's voxels within 3 m of a place's edge are left out (a float holed by its hull's shape
  there); the crews walk round a boat run up on the beach (its voxels are solid), so a camp's stay
  runs a little longer; the mugs and plates are drawn at the stand-in's hands for the clip when the
  full figures have not loaded (not seen with the full figures yet); none of it seen in the browser
  (node tests only: test/voyages.test.js).
  [PLAN3 phase BK](plans/PLAN3.md#phase-bk--voyages-boats-from-harbour-to-harbour-their-crews-ashore)
- **AJ — police and riots, what is left**: the crowd's agents (src/city/crowd.js) go round the
  buildings but not round each other or the parked cars; a stolen car is not chased on the road.
  [PLAN3 phase AJ](plans/PLAN3.md#phase-aj--the-citys-police-crime-and-riots)
- **AV — the AAA look on the other scenes** (phase AU built it and tuned it on the Fantasy
  world's village; the great forest and the city done; the main materials now scanned CC0 sets,
  render/pbrScans.js): the materials, their mapping and weathering scene by scene (the camp
  island, the carrier, the interiors); the village's default camera loads the great forest; the
  frame time on integrated GPUs (the great forest ~100–200 ms a frame on Intel UHD at high, the
  city ~70 ms; the dock 137 ms on high with the machine loaded); the medium and low tiers not yet
  made cheaper. **Written but not yet seen in the browser** (the machine was saturated; check
  them): the scanned sets' look at the dock, in the great forest and in the city (and the bake's
  wall time with them: one run measured 182 s with 14 scans and 10 cached layers while the page
  itself took 590 s to load; `PBR_BAKE.split` says where it goes); the city's road markings
  (render/cityMarks.js), its street furniture, roof plant and window frames (render/cityProps.js:
  the frames do not recess the pane, there is no reveal yet) and its flat roofs as gravel; the
  fog volume on (render/weatherZones.js: the clear before its blend and the ground under the
  trees mended); the steam as wisps (render/smoke.js `steamDepth`); the bark's fill under the
  canopy; riverPatrol facing the camp. The ground's terraces of 3 or more voxels are now laid onto
  a height field blurred over 17×17 columns (render/mesher.js groundOf: soil, grass, sand, gravel;
  meshing a ground chunk ~2–3× slower); the parked cars of the yards (world.cars at rest) are
  now shaped bodies over their hidden voxels, as the city's traffic (render/carShape.js, branch
  cars2: see the winter car item); still open: the
  armour range not yet dressed (its tests' lines of fire), the tank field's trees (at its metre
  voxels a tree is a few leaf voxels: none planted), the city's entrance canopies (left out at
  its 1 m grid: to draw instead); the pine and needle-litter textures smear past ~10 m (to check again
  with the scans); its opening camera (to check: the TODO had it in a crown).
  [PLAN3 phase AV](plans/PLAN3.md#phase-av--the-aaa-look-on-the-other-scenes)
- **AW–BC, BF — the frigate and open boats, what is left**: listed under *Known shortfalls* below
  (the frigate under way, her crew, open boats).
  [PLAN3 phase BB](plans/PLAN3.md#phase-bb--the-frigates-crew)

Steps [PLAN1](plans/PLAN1.md) left for later (all its phases are built):

- Archetypes: sculpted variants instead of the accessory layer on the soldier figure.
  [PLAN1 §3](plans/PLAN1.md#3-soldier-becomes-human-archetypes-and-a-skill-tree-xl-split-into-3a3d)
- Command intel: the command post's monitor wall (render-to-texture of each headcam; the feeds are on the board, w.intel[side].feeds), and the command's own fire support beyond the air strike (artillery).
  [PLAN1 §7](plans/PLAN1.md#7-a-headset-with-a-camera-under-the-helmet-constantly-linked-to-command-intel-ml)
- The SUV: real jointed suspension arms (computed suspension for now).
  [PLAN1 §11](plans/PLAN1.md#11-an-suv-built-from-sub-objects-physically-driven-coming-apart-when-hit-xl)

Requested 2026-11-23, not started. The plan below is split by domain; each part says what it builds
on. Last comes a demo movie that combines them with the existing features.

Principle for all of it: **quality scales with the hardware.** On the development laptop (Intel
UHD, integrated GPU) aim for the best look its performance allows. On better hardware the same
scene must look better, and still run smoothly. Every new feature therefore has tiers (render/quality.js):

- what the integrated GPU gets: the baseline, made as good as possible;
- what a discrete GPU gets on top: more detail, a longer distance, higher resolution, more samples,
  full simulation instead of a cheaper stand-in.

The adaptive quality picks the tier by measured frame time. Expensive per-character work (facial
animation, cloth, hair) is level-of-detail by distance to the camera.

This applies to the existing features too, not only to new ones. **The quality audit of the
existing features: partly done (2026-11-25, branch qualityAudit).** render/quality.js now gives
each tier the audit's fields; medium and below keep the numbers the features were tuned to on the
laptop, high and ultra get more (test/qualityTiers.test.js: every tier has every field, each
field better or equal a tier up). They are read at run time (quality.js `LIVE`,
render/qualityApply.js): a switch changes numbers, it compiles and builds nothing.

- ~~**Textures:** the scanned CC0 sets at 1K on high and ultra, not 512 for all; anisotropic
  filtering~~ (`tex` 1024 on high and ultra, the scans' own size; `aniso` 16 there, 8 below).
- ~~**Water:** ocean tessellation, spray counts~~ (`oceanSeg` × the rings and segments at a world's
  build; `sprayNear` m within which an impact throws all its spray; `waterMirror` the planar
  mirror's size, ultra ¾ of the frame).
- ~~**Figures:** the full figures at a longer distance~~ (`figFar` 23 / 30 / 40 m, `figFull` the
  full-detail budget 4 / 6 / 10, `figDetail` the full sculpt within 6 / 9 / 14 m, `animRates` the
  far figures' animation every 8th frame on the laptop, every 4th on ultra).
- ~~**Creatures:** the detail distances~~ (`creatureLod` × the fur shells' and small parts'
  distances: animals, monkeys, the giant spider, the kraken's rings and suckers).
- ~~**Vegetation:** leaf-card density, the ground cover's reach~~ (`leafNear` 20 / 28 / 40 m,
  `cover` × the tufts', flowers' and mushrooms' range).
- ~~**Effects:** the flames' particles, the volumetric smoke's steps~~ (`flameNear`, `smokeSteps`).
- ~~**World:** the edge ground's reach~~ (`viewReach` × its fade).
- ~~**Crowds:** how many are drawn in full~~ (`crowdNear` × the city's near people, their count).
- ~~The adaptive ladder climbs past high to ultra~~ (quality.js `autoStep`: into ultra on frames
  under 15 ms for ~12 s; a level too slow right after a climb is not tried again for 2 min). Auto
  starts by the GPU (`gpuClass`, `startLevel`): high on a discrete one, medium on an integrated
  one (it bakes and builds at the size it runs; it starts at the 512 textures as before).
- ~~A quality switch froze the page~~ (medium → lowest in the intro, 25 s and 44 programs: the
  textures baked again at the new size). render/pbr.js `pbrSwitchPlan`: the same size does nothing,
  a smaller one is copied from the bigger arrays' mips (no bake, no program), a bigger one bakes in
  the background while the old arrays are drawn.

Measured on the laptop (Intel UHD, three other agents loading it): the auto tier settles at
lowest in the intro, the city and the great forest, before and after, and
the code at lowest does the same work as before (its numbers unchanged). Frame times in ms, mean /
median, at lowest, two or three runs each, base 7cffb64 and the new code served side by side and run in turn
(the machine's load from the other agents moved them by ±40 %):

| Scene | Before | After |
|---|---|---|
| intro (the switch runs' 10 s controls) | 102–205 / 100–167 | 92–202 / 83–167 |
| city | 178 / 134–200 | 300–327 / 268–334 (one run) |
| greatForest | 213–304 / 180–250 | 187–317 / 183–251 |

Loading (the loading screen gone): intro 91–169 s before, 65–96 s after; greatForest 79–126 s
before, 89–100 s after; city 183 s before, 163 s after. The city's one after-run was slower; it was
not repeated (the same code runs at lowest; a second pair would tell noise from cost). Holding
high or ultra on the laptop (`?quality=`, the intro): 214–371 ms and 156–187 ms, the movie at
other moments, so not a cost estimate; the discrete GPU's numbers are still to measure. The
switch (intro, a 10 s window after it, warm texture cache): medium → lowest before 2.6 s the
longest frame (3.6 s of frames over 300 ms), after 0.5 s and 0 programs (a copy from the mips);
lowest → medium before 9.9 s (16 s slow), after 2.3 s (4 s slow, the bake behind) and 0 programs.
A step down at load while the first bake is still running now waits for it and copies (made
afresh before: every layer baked again, ~40 programs).

Left of the audit:

- **Textures:** 2K sets on ultra. The arrays hold every layer (37 × 2 arrays: ~400 MB at 1024,
  1.6 GB at 2048), so 2K needs arrays of only the layers a scene uses (an index table) and the
  2K scans fetched (scripts/fetch-textures.mjs). A switch up to 1024 still reads each baked layer
  back for the cache in one go (a stall of a second or so on the first visit), not spread over
  frames.
- **Shadows:** cascades, or a shadow camera fitted round the view (today it covers the whole
  world once, view.js sizeShadows); contact shadows.
- **Ambient occlusion and reflections:** screen-space reflections on water and wet ground (there
  are none yet); GTAO's samples are a define (8 high, 16 ultra): the climb high → ultra compiles
  it once.
- **Figures:** the clothing shader's weave and folds (no detail knob), hair (a painted texture,
  no strands), cloth and hair simulation on figures (none yet; the sails' LOD is ship/frigateSim.js
  `LOD.near`); facial animation is tiered (faceNear / faceFar).
- **Creatures:** more fur shells on ultra (built at construction: render/animals.js `SHELLS`,
  dogs.js, beasts.js); the herds (sim/animals.js LOD).
- **Vegetation:** tree and leaf-card density at build (render/trees.js `cards`), the grass fur's
  reach (grassFur.js `FUR_RINGS`, rebuilt by setGrassDetail), forest billboards (none yet).
- **Water:** the caustics' loop (render/waterOptics.js, fixed at 3), underwater fog quality, the
  spray pools' sizes (waveSpray.js `MAX`, built once).
- **Effects:** particle pool sizes (flames.js 16000, impactFx.js 3000: built once), the smoke's
  grid drawn at full resolution (render/volume.js, no downscale).
- **World:** the view distance itself (the far plane is set by the world's size; viewReach moves
  only the edge's fade), the near place's meshing (lodNear, meshMs: already tiered).
- **Simulation:** the quiet places' 10 Hz heat cadence, the GPU air on a discrete GPU, the sea's
  spray and buoyancy samples: not touched (tests rely on their outcomes).
- Measured only on the laptop; on a discrete GPU, see that it starts at high and climbs to ultra,
  and the cost of each.

- **Figures: facial animation.** Faces move: blinks, eyes that follow a look target, brows, the
  jaw and lips with speech (visemes from the dialogue lines' text), and expressions (calm, strain,
  fear, pain, anger, shouting) driven by the agent's state: hurt, firing, suppressed, talking.
  This needs a face rig on the sculpt (jaw, lids, brows, lip corners) or morph targets. It builds
  on src/operator/garment.js `faceOf`, where faces are painted and seeded per person, and on the
  dialogue (src/story). The eyes are painted over the sockets today, so real eye openings come
  first (see Known shortfalls, the period figures).
  Facial animation costs CPU and GPU, so it is level-of-detail: it runs only in a close-up or
  near the camera, the way the cloth simulation already does. Lip sync and expressions run near
  the camera; farther out a face keeps its blinks or holds still. The distance thresholds scale
  with the quality tier.
  **Built (2026-11-24, branch faces):** operator/faceRig.js (the rig), operator/faceAnim.js (the
  animation), test/faceAnim.test.js, the lab page faces.html.
  - The rig: at the sculpt's full and game spacings the head has an orbit's hollow and a pit for each
    eye; a bare head gets eyeballs (turned by the gaze) and lids (patches of a sphere placed by the
    vertex shader, so they shut edge to edge at any spacing); every head has its skin cut along the
    mouth's line, the lips' rims, the mouth's inside and two rows of teeth; below the line the skin
    turns with the jaw. Brows, the mouth's corners and the lips move by smooth fields. All of it in
    the figures' vertex shader from twelve numbers (uFA, uFB, uFG): no morph targets, no extra
    bones, no memory per figure. The soldier's eyes stay behind his glasses (he has the mouth and
    the brows); the far and low sculpts keep the painted face.
  - The animation: blinks, glances and a look target (the eyes first, the head part of the way:
    OperatorFigure.setLookAt), the lips from a line's text (visemes from its spelling, timed to its
    duration: say), expressions (calm, strain, fear, pain, anger, shout, dead) from the agent's state
    (faceStateOf: lastHitT, shotAt, flee, the firing flash, carrying and climbing clips).
  - Level of detail: render/quality.js faceNear / faceFar (ultra 9 / 18 m, high 5.5 / 10, medium
    4 / 7, low 3 / 5, lowest 2 / 3.5); a long lens brings a face near; faceCloseUp forces it.
  - Cost (Intel UHD, the lab, 2026-11-24): the logic 1.6 µs a face a frame fully animated (1.9 µs
    with the level's distance test), 0.3 µs blinking, 0.02 µs still; six faces animated or still
    drew in the same frame time (1.24 against 1.23 ms): the vertex shader's work is the same either
    way, and small beside the figure's fragment shader. A rigged head is ~590 vertices more.
  **Art pass (2026-11-25, branch faces2), from the verify7 shots:**
  - The black pits by the mouth's corners: the folds from the nose to the corners were capsules
    carved under the skin, a hidden void the mesh met as a pit; now the surface is let in a
    millimetre along the line (sculpt.js gFace). The cut's two ends one inner point for both lips'
    rims (faceRig.js addMouth: the corner sealed), the mouth's inside wider (it covers the corners
    with the jaw open). Tested by rays at the mouth, shut and open (no ray sees the head's inside).
  - Lips with volume (an upper roll and a fuller lower lip in the sculpt), their red fitted to them,
    upright creases; each rim darkens into the mouth (aUV.x 2 on its inner edge).
  - The eyes: the eyeball and lids 1.5 mm forward, the pit snug round them (PIT, PITY) and the lids'
    roots flared into the skin (FLARE): no dark well round the eye; a relaxed opening (the upper lid
    ~1.5 mm over the iris, the lower at its foot; the iris 5.7 mm); the socket's shade soft on a
    rigged eye. Lashes: thin wedges from each lid's edge (64 upper, 20 lower an eye, ~170 triangles
    a head), moved with the lid in the vertex shader, shown at the face's level 2 (uFG.w: folded to
    nothing beyond faceNear, which follows the quality tier). Tested: the opening's bounds, the
    roots in the skin.
  - The stipple over the skin and the gear in close-ups: noise octaves finer than ~3 pixels (the
    skin's pores at 2600 and 5200 /m, its stubble, the gear's 1300–2000 /m bumps, the webbing's
    sine) aliased, the bump's per-quad derivative most of all; every fine octave is now faded to its
    mean by the pixel's footprint (shader.js aF / vQ / vA), the skin's pores shallow (cheaper too:
    far away the fine noise is skipped). Crow's feet and brow lines smooth, not stepped.
  - The soldier's glasses: two wrapped lenses cut to the eyes, a frame round each, a bridge, arms
    back to the ears (sculpt.js); the lens a dark tinted glass with the sky and the ground in it
    by its reflection (shader.js LENS: without an environment map it was a black band) and the eye
    faintly behind it.
  - Bare hands (a captain's): their occlusion was baked round the rifle's grip; lightened
    (rig.js BARE_HAND_AO), the fingers no longer black.
  - Beards: the 'beard' look was a sphere's band on the head bone, on one jaw; now a shell over the
    jaw's own skin (faceRig.js beardMask, beardShell: the same both sides, fuller at the chin),
    skinned as the face and moved by its rig, the beard painted under it and on the far meshes
    (uBuild.w). Tested: the mask's and the shell's symmetry. Hair and beard blend into the skin
    across their triangles (sculpt.js uvHead v): no staircase at their edge.
  - Round hats' brims (felt, tarred, a gentleman's round hat): a lathe with a rolled edge, 64
    segments, not a 24-sided 12 mm disc (the black jagged rim).
  - The figures' load that never ended (tavernInside: people loading for 445 s): the sculpt's
    workers had no watchdog; a worker that died without an error or a message lost left the
    promise for good. Now (rig.js sculptParts, SCULPT_WATCH) a worker silent 30 s (60 s before its
    first word; time the page itself stood still not counted) or a messageerror is given up and
    its parts sculpted in a new worker, then on the page; `window.fire.figures().people.waiting`
    says what is pending (each part, where, how far, how long quiet), `.sculpt` the give-ups.
    Tested with fake workers (test/sculptWatch.test.js). The program's compile already had its
    time limit (enemies.js warmUp).
  **Left:**
  - Seen in the lab (faces.html: `hair=beard`, `clay=1|2`, `cy=`); the scene shots (the captain's
    papers, the tavern's locals, the intro's gentleman) to be taken again after the merge. The
    brows are still painted bands, the hairline the sculpt's staircase in relief (its colour now
    blended), the upper lid's show a little large; no tongue; the lashes are one colour.
  - Beard styles (a short one, a moustache alone, sideburns) and its shell's strands (it is one
    surface with a strand texture); grey with age only by colour.
  - The lips follow spelling, not sound: no phoneme dictionary, and nothing is timed to the voice's
    audio (audio/introSound.js) beyond the line's duration.
  - Who speaks: the dialogue box's agent (story/dialogueBox.js) and the intro's yard captain
    (introMovie.js line) get their lines; the captain's line at sea ("Cut the lines!") has no man
    of the crew to say it; yardTalk's lines and the squads' radio calls and shouts do not move
    lips yet (shoutAt / orderAt are read by faceStateOf but nothing sets them). People in a talk
    clip with no line murmur.
  - The simulation has no suppression value per man: fear comes from a shot passed close
    (e.shotAt), fleeing, or e.fear. The crews (render/frigateCrew.js) show only dead, knocked down
    and hauling.
  - A figure on its low meshes (beyond the figure's own detail distance) has no rig, so on ultra
    faceFar (18 m) is cut short by it; the figures' full-detail distance should follow the tier
    (the quality audit).
  - The shadow pass draws the face at rest (the depth material has no rig): unseen at these sizes.
  - Wrinkles with the expressions (the brow's furrow, crow's feet), wet eyes, tears, a tongue.
- **Sky: real clouds with shading.** Volumetric clouds (raymarched, or a layered cloud texture
  with self-shadowing): lit by the sun, silver linings, dark undersides, shadows cast on the
  ground. They move with the wind and form from the weather: cover, rain, storm, the magicians'
  conjured weather (src/ai/weatherMagic.js). They are also lit at night and by lightning, and
  they scale with the quality tier (see the principle below).
  Done (branch clouds): render/clouds.js (the layer as a volume on medium and up, flat and shaded
  on low and lowest; the shadows on the ground from the same tiled map, sim/clouds.js),
  render/lightningFlash.js (the flash capped), test/cloudsSky.test.js, test/pages/clouds.html
  (the sky alone, with a bench). Left over:
  - the stars are now hidden by the cloud in front of each and by the haze and fog (branch
    night2: render/sky.js starFrag); the moon's disc is still drawn over the clouds, only dimmed
    by the cover;
  - the sun's beams (cloudShafts) are in the sky's picture only: no shafts in front of the scene's
    own geometry (that needs the depth: a post pass like the ground fog's);
  - the volume is not in the water's mirror nor in the environment map (both get the flat layer);
    from above the layer (a flight over 1200 m) the clouds are not drawn in front of the ground;
  - the layer is one map repeated (4 km for cumulus) with a slow change laid over it: far off the
    rows of cloud can be told; a second layer (cirrus high up) and an anvil on the storm's towers
    are not there; the weather zones (a local shower) have no cloud of their own over them;
  - the fog banks' puffs and the spells' swirl are lit by the night's light now, but the
    tankDuel's conjured night was not looked at again in the browser (the sky's keys and the night
    spell's hour are covered by the test).
- **Shores: sand banks and dunes.** At the shore, real sand banks: bars under shallow water,
  ripples, wet and dry sand, a swash line, shells and wrack (seaweed). Behind the beach,
  wind-shaped dunes with marram grass on their crests and sides, a blow-out (a hollow scoured out
  by the wind), and paths through them. The dune grass bends in the wind, and the bare sand blows
  (src/sim/sand.js already moves wind-blown sand). This builds on models/beach.js, models/campIsland.js
  and render/mesher.js `shoreLayers`.
  - Built (branch dunes; the scenario `dunes`; test/shores.test.js): the banks (models/beach.js
    `seaFloor`, the beach's `bars`), the swash and the ripple marks (render/waterSurface.js
    `addUnderwater` shore, render/waterOptics.js `SWASH`; the depth map's second channel says
    where the shore is: render/ocean.js `shoreNear`), shells and wrack and the marram's tufts
    (models/beach.js `beachShore`, render/shore.js, by the quality's `shore`), the dunes
    (models/dunes.js; the beach's `rows`, `blowout`, `paths`). Also the castle pond as one
    round sheet inside its ring (render/waterSurface.js `basinsOf`).
  - Left: the camp island's south shore and the intro's beach still have the old low bank and turf
    voxels (pass `rows`, `bars` and lay `beachShore` in models/campIsland.js). The drawn marram
    is not in the simulation: it does not burn, shelter the sand or hold it (the old turf voxels
    did; a blow-out does not grow where it is lost). The swash is drawn only: it does not wet the
    sand's columns (sim/sand.js keeps its own strand by height), move the shells or wrack, or
    reach a walker's feet (sim/wading.js). The sea's own edge (render/ocean.js) does not rise and
    fall with the swash. The ripple marks follow the wind's waves, not the bars' refraction; the
    tide does not move the line. Other basins (a trough, a well, a canal's lock) are still drawn
    column by column: `basinsOf` knows only the fountains' ponds.
  - Fixed since the dunes shots (water2): the sea's shore foam is a thin lacy line over a smoothed,
    finer shallows depth (ocean.js `shallowDepth`), the strand's one-voxel terraces are laid onto
    one ramp (mesher.js `GROUND_RAMP`; the beach's two-voxel crust had no 5³ slope, so it got no
    ground field at all), driftwood is drawn as weathered logs (render/shore.js `driftLog`; no wood
    voxels: it does not burn). The worker meshing jobs carry a wider margin (sampleMargin: 8 + the
    ramp's reach + 3 across, 11 up and down).
  - Fixed in water3 (shots: water3-shots W3-after3-*): the strand's hard straight line and band had
    four causes, each found with the others switched off: (1) the shore shader normalized the normal
    inside its band and not outside it (render/waterSurface.js: the ripples' normal now keeps its
    length); (2) the terraces' one-voxel risers were not laid onto the ramp (their density's slope
    is level), a little face under it at each edge, dark in its occlusion (mesher.js `oneStep`);
    (3) the ground's occlusion probed from the ramp sunk under a tread (darker down each terrace,
    light at its edge: now from the voxels' surface, a voxel further out); (4) the voxels' colours,
    each its band's, with a hard line between (models/beach.js beachColor `at`, BAND_FADE: they fade
    over a few metres, the line wandering). The dune beach's terraces (16–22 columns) were also wider
    than the ramp's reach (12): it is now by tier (quality.js groundRamp 32/24/24/16/12; terraces up
    to ~1.3× it are one slope). The wet/dry line is drawn in the shader on one sand layer
    (addUnderwater `wet`: dark to a ragged line about the swash's reach, a damp fringe fading into the
    dry; the wetSand layer only under the water), the swash's front ragged (its reach by place at
    three scales, its phase at two), the shore band 9 m (SWASH.near). Left: the ocean's own surface
    still runs up the slope over the swash; the dune foot (z ≈ 36 m in the dunes scene) keeps a trough
    a few cm deep where the dune meets the beach; the sand shows a regular lattice of dark smudges
    (seen from above; the texture's dirt or its repeat, not looked into); render/sand.js's ripple
    decals are flat quads at the voxels' tops, not on the ramp, and stop at the strand's column line.
    In the castle the pond's water is now one round, one-tone
    sheet, but its stone ring stands ~0.6 m outside the water with a trench between (the lining's
    outer face and holes show): the court's masonry and its voxels do not meet there
    (render/castleCourt.js; the test court on flat ground is right).
- **Animals: afraid of water; apes; schools of fish.**
  - Afraid of water: apes, monkeys and other water-shy animals keep off water deeper than a paddle.
    A river or a pool bounds their range, and they flee along the bank rather than through it.
    This builds on src/sim/monkeys.js and herds.js; dogs.js already keeps its search on dry ground
    (`castGoal`/`dryWay`).
  - Apes: a new species, sculpted (not tube bodies). They knuckle-walk, climb, carry and throw
    things, show threat displays and live as a troop with a silverback.
  - Schools of fish: a school that moves as one, turns together, splits and closes round a
    diver, a boat or a torpedo, and scatters from a splash or a shot. The fish are drawn
    instanced, so hundreds cost little. This builds on sim/seaLife.js.
  - Built (branch creatures3): sim/waterShy.js (a species' `waterShy` depth; dry goals and ways,
    along the bank in flight, a stop and a call at the edge: cats, lions, leopards, rabbits,
    squirrels, mice, sheep, the monkeys' ground links, the apes); sim/apes.js with
    render/sculpt.js, render/apeAnatomy.js, render/apePose.js, render/apes.js (gorillas and
    chimpanzees, the `apes` object, the scene `apeGlade`); sim/fishSchool.js (boids) under
    sim/seaLife.js, drawn by render/seaLife.js (FISH_TIERS), in the reef and under the submarine
    (seaLife kind `open`). Tests: waterShy, apes, apeSculpt, fishSchools. Left over:
    - The young do not ride their mothers; no nests at dusk; a charge never strikes (it
      always stops short), and what the silverback throws does not hurt; no play among the young.
    - The apes' coat is shells without self-shadow and has no wet look; the saddle is laid on by
      place, not painted. Their bodies do not collide with men or each other (they keep their
      places), and a round does not yet wound them (no ray test against them: sim/fear.js rayAnimal).
    - Fish: a school does not feed or change shape by the time of day, no fish taken; an
      obstacle is a capsule (a hull's real shape is not used); the school's fish are steered on
      the CPU (a GPU pass would carry thousands).
  - Built (branch creatures4):
    - Fish that look like fish (render/fishLook.js, drawn by render/seaLife.js): each species its
      own lofted shape (a slim sardine, a deep flat sergeant major in place of the blue
      damselfish, a heavy grouper; forked, square or rounded tails; dorsal, anal, pectoral and
      pelvic fins; eyes with an iris and pupil), its own skin (counter-shaded; a sardine's dark
      blue-green back and row of spots, a yellowtail snapper's band, a sergeant major's five
      bars, a grouper's blotches, a wrasse's lines), a silver flank that mirrors the water's light
      (bright from above, dark below: it flashes as a fish rolls into its turn, and the fish now
      roll into their turns), an iridescent sheen by the angle, rayed fins lit through; the sea's
      light by depth (fishLightAt: red goes first) and, from above, the water up to the eye; the
      murk round an underwater eye stays the scene's fog. FISH_TIERS' `detail`: ~590 triangles a
      fish on high, ~260 on lowest.
    - The reef's schools scattered every few seconds after loading: every dolphin's leap and blow
      (sim/cetaceans.js splashAt) was a fright within ~12 m. Those splashes (the pod's, the whale's)
      now frighten a school only right over it (sim/seaLife.js `habitual`).
    - A bait ball (sim/fishSchool.js BALLS, sim/seaLife.js hunterNear): a shark attacking near or
      dolphins swimming round a sardine or snapper school pack it tight and round, milling, edging
      off; a strike into it bursts it.
    - Monkeys sculpted on the apes' machinery (render/monkeyAnatomy.js: macaque, capuchin, langur;
      hands and feet in proportion, a five-bone tail; render/monkeyPose.js: poses by aims, the
      tail lifted, curled and waving; render/monkeys.js: one draw a monkey, MONKEY_TIERS, three
      levels). The old pink wedge under a macaque was the rump hung on the root bone; gone with the
      tube body (the pads are small bare patches on the pelvis now). sim/monkeys.js unchanged.
    - Faces that move (render/apeFace.js over operator/faceAnim.js, LOD by faceNear/faceFar): eight
      face bones (brows, upper lids, lips, corners), the mouth cut along its line with its inside
      and teeth (render/creatureSculpt.js cutMouth, faceParts); blinks, the display's threat with
      bared teeth, the pant-hoot's funnel, alert, content; apes and monkeys alike.
    - The sculpts off the main thread (render/creatureSculpt.worker.js via sculptClient.js): every
      build of a scene asked for as its creatures appear, coarsest first; the nearest level there
      stands in meanwhile. A silverback's finest at ultra is ~1.4 s in the worker, nothing on the
      main thread. creatures.html: a lab for the three (quick shots).
    - Tests: fishLook, monkeySculpt, apeFace; fishSchools (bait ball, the dolphins' splashes).
    - Left over: skinning is linear (an armpit with the arms overhead, the rump of a sitting monkey
      stretch a few cm: dual quaternions or corrective bones); the eyes have no iris and do not
      follow a gaze (no eye bones); lower lids not built; the bait ball is round-ish but flattened
      (about half as tall as wide) and never feeds the hunter; monkey coat strands are the apes'
      shell shader at a finer density (no guard hairs, no wet look); the worker is not inlined in
      the single-file builds (scripts/build-rig-artifact.mjs: falls back to the main thread).
    - Water-shy: the bank is felt by probing ahead, not planned round (an animal in a narrow
      spit between two waters can stand stuck till its goal lapses); bridges and fords are not
      sought out.
  - Built (branch creatures5, after the verify7 shots):
    - No fish was drawn anywhere since creatures4 (the reef's schools, the lab's bait ball: only
      the shark showed): render/fishLook.js set `metalnessFactor` before three's chunk declares
      it, so the fish shader did not compile. Fixed; test/coatLook.test.js now spells each
      creature shader's chunks out and checks every value is set after its declaration.
    - The coat takes the light (render/apes.js coatMaterial): a physical material with a sheen on
      the hair (a soft glow along the outline against the light, its share of the sky's and the
      ground's light), black hair ~5% albedo (was ~2.8%: near-black silhouettes in apeGlade), the
      skin under the hair a shade darker than its strands (was half), the strands within ±30% of the
      coat's shade and that difference fading as they come under a pixel (the monkeys' salt and
      pepper); a silverback's saddle greyer (it read white). Bounds in test/coatLook.test.js.
    - The eyes open on the iris (render/creatureSculpt.js LID_OPEN: the upper lid's edge at 33°
      over the axis, the lower at −35°; it was 20°, over the pupil, so a sitting monkey's
      heavy-lidded eyes read as pale balls); a monkey's eyeball 15% larger. Tested.
    - apeGlade's camera stands on the pool's west bank (it was down in the grass at the water's
      level), the troop across the glade; the reef's default view looks down through the shallows
      at the sardines that keep under the surface there; the lab's bait ball framed with its
      shark (creatures.html `hunt=1`: the shark made with the sea life, so it is drawn).
    - riverBank: a small scene staging the water-shy at a stream (sheep, rabbits, a cat,
      macaques; a man walking the west side drives them to it): at the edge they stop and call,
      none goes in (test/riverBank.test.js).
    - Left: the coat's shells still have no self-shadowing (a deep coat's inside is lit as its
      tips) and no wet look; the sheen is the material's (Charlie) lobe, not a hair fibre's
      (Kajiya-Kay / Marschner: the two highlights along the strand); the lids are shells over the
      eyeball, not folds of the face's skin; the bait ball still never feeds the hunter; the reef's school framed is where it starts
      (it roams: a camera that follows a school is not done).
- **Dog scent: what fades it.** Built 2026-11-24 (src/sim/dogs.js, test/dogScent.test.js): each
  crumb fades by the ground it lies on (`SCENT_GROUND`: mud, standing water, running water), the
  rain washes all of it, flowers and tar mask it, smoke at the dog's nose covers everything; the
  dog loses the trail there and casts round ahead on dry ground (`castAhead`) to pick it up
  beyond. The airborne cone swings and is torn thin by the wind's gusts (`smellRange`'s `air`,
  the gustiness measured in `w.scentAir`). What is left:
  - Tar is only the `pitch` material or a scene's `w.tarAt`: the city's streets are dark concrete
    (models/cityStreets.js), so they do not count as tar yet.
  - Rain washes a trail under a roof as well as in the open (no shelter test).
  - Turbulence near a fire or in a helicopter's downwash does not break the cone (only the
    weather's wind does).
  - No scene shows it yet (a trail through a stream, a dog casting on the far bank).
- **Soldiers: entry from the roof, calls, marking targets.** Built 2026-11-24; what is left under
  each:
  - Window entry (src/ai/windowEntry.js over ropeTeam.js and rope.js; test/windowEntry.test.js;
    `?scenario=windowEntry`, an office shell: models/officeShell.js): ropes over the windows, down
    the wall, a breaker on each pane and "Go!", or the swing in feet first; in, their sides of the
    window, "room clear". Left:
    - The office is a plain shell (slabs, walls, single panes). The real office and lab are the
      demo movie's.
    - Laminated glass is not entered (it would hold): no charge or cutter for it.
    - No flashbang goes in before them, and men on the ropes are not covered from the roof.
    - The clips (rappelHold, placeBreaker, windowSwing in operator/rig.js) were written blind and
      looked at only in the end shots: the swing's pose and the hands on the rope need a pass in
      the Rig. The rope is not drawn swinging with the man (it hangs straight from the anchor to
      his hand).
    - Inside they hold their corners and engage what the team has identified; they do not go on
      to clear the next rooms as one drill (the squad's own breach and clearing take over).
    - The squad's status and the events say what happens; there is no subtitle or sound for the
      breaker firing beyond the glass itself.
  - "This way is blocked" (src/ai/blockedWay.js; test/blockedWay.test.js): a locked door, rubble
    or an obstacle, fire, a drop without a rope, deep water, wire; called on the radio or shouted;
    the mark closes the squad's grid there for a time; the teams that hear it reroute. Left:
    - The guards (ai/enemies.js) and the city's people do not call or use the marks, only squads.
    - "Rubble" is told from "an obstacle" by a voxel with no owner: crude.
    - Deep water is called only by a man whose load would sink him; a swimmer just swims.
    - A mark is a circle on one level; a blocked stair between floors (path3d) is not marked.
  - Laser marking (src/ai/laserMark.js, in ai/fireSupport.js; test/laserMark.test.js; drawn by
    render/soldierFx.js): the beam and dot, the call with grid and description, the strike on
    the dot, following a target that moves, off when the marker is hit or loses sight. Left:
    - The squad marks only through its call for support on a cornered enemy (stepCornered);
      there is no order or key for the player to mark a target.
    - A tank's and a sniper's fire follow the dot; a jet flight tasked through ai/flight.js gets
      the point once, when called.
    - The enemy does not react to a dot on him yet (`dotsNear` is there for the senses work:
      "Senses: mirrors, reflections and glass").
    - The beam is not stopped by glass or bent by water; it ends at the target.
  - Flare gun (src/sim/signalFlares.js; test/signalFlares.test.js; drawn by render/soldierFx.js):
    signal (red, green) and illumination flares: the rise, the parachute, the drift, the light
    for the AI's eyes (`w.flareBeams`), ignition where one lands burning, friends who come,
    enemies who look, the teams' own decisions (the squad model's Flare gun). Left:
    - No clip of the shot itself (the arm raised, the gun): he signals.
    - The light is a point light without shadows (a shadow-casting one would cost too much on
      the laptop; ultra could have it).
    - Guards and animals do not react to a flare; the player has no flare gun.
    - A green star means the same as a red one.
- **Senses: mirrors, reflections and glass.**
  - Seeing by reflection: agents use highly reflective surfaces in the world to see round corners
    and behind them: mirrors, polished metal, dark glass at night, shop windows, a car's mirrors
    and paint, still water. In a reflection they spot enemies (other agents, you), dangers
    (explosives, trip wires, a marked laser dot) and places to hide or lie in ambush. A sight line
    may take one bounce off a reflective surface; how well it shows depends on the surface (a
    mirror clear, glass faint by day and clear against a dark room), its size, its angle and the
    light. What is seen this way is less sure than a direct sighting. A reflection works both
    ways: whoever an agent sees in a mirror can see him in it.
  - Breaking them: an agent who suspects the enemy watches him through a mirror or a reflective
    pane breaks it (a shot, a blow, a thrown thing), or keeps out of what it shows. He also
    covers or avoids his own reflection when he sneaks.
  - Looking through glass: agents look through windows, glass doors and partitions to spot
    enemies, dangers and hiding places before they go in. Glass already dims a sight line
    (src/ai/perception.js `sightLine`: glass and foliage); still to add are the things that
    change it: dirty, frosted, misted, tinted or wet glass, glare by day and a lit room seen
    from the dark (and not the other way round), curtains and blinds.
  - It builds on the hand mirror round a corner that the soldiers already use (src/ai/peek.js
    `mirrorPeek`, a mirror in the kit or a shard of glass) and the security cameras below as
    another sense. Mirrors and panes are also drawn with real reflections where the quality tier
    allows (planar or screen-space reflections on the higher tiers).
  - Built (branch surveil; test/reflect.test.js, test/glassSight.test.js): ai/reflect.js (the
    surfaces, the bounce, its quality by kind, size, angle and light; a convex mirror's wide, small
    image); ai/perception.js perceive takes one bounce when the straight line fails (the mirror in
    his field of view, REFLECT_K less exposure, `via`/`unsure` on the result; both ways by the
    geometry; looked for within 60 m only); w.mirrors (sim/surveil.js): the placed mirrors
    (models/surveillance.js `mirror`: wall, convex, polished metal, still water), both faces of
    every window (glass against its back light, measured each second) and the cars' wing mirrors
    and paint. Breaking them (sim/surveil.js waryOfMirrors, every 0.5 s per agent): a round at it,
    a blow within reach, else a step to the spot least on show (reflectionRisk / leastShown).
    Dangers and hiding places spotted directly or in a mirror (spotDangers: w.charges, w.traps,
    w.lasers, w.laserDots, w.hides). Glass (ai/glass.js): a window's or a glass door's state
    (surface clear / dirty / tinted / misted / frosted, wet, blind, curtain: W.glass at run time,
    or the window's params), the veil of the looker's own side's light, glare by day; the guards'
    and the squads' noticing line goes through it (ai/enemies.js seeLine; `sightLine` stays the
    plain test). Drawn: render/surveil.js, planar mirrors (Reflector) on ultra (3, 1024) and high
    (1, 512), a polished surface below (render/quality.js SURVEIL_QUALITY).
  - The mirrors read too dark (verify7, surveilPost at night): one not drawn as a planar
    reflection (medium and below; all but the nearest on high) was all metal, lit only by the
    environment map (the night sky's: black in a lit office). Now glass on silver, part metal
    (render/surveil.js MIRROR_LOOK): the room's lamps light it and show in it as sharp highlights.
    Left: a lit room is still not in its reflection (a local light probe or a cube capture of the
    room would be: the planar tiers do it for the nearest).
  - Left: the avoid step is only decided (e.mirrorAct.to), not walked (no hook in the squads'
    or the guards' movement), and covering one's own reflection is not done; windows' glass states
    are not drawn (render/windows.js: frosted, misted, blinds, curtains), nor have the window model's
    editor params for them; glass in other prims (the office's windows, a car's glass) has plain
    glass (no state) unless set in w.paneStates; screen-space reflections not done; the dragon
    sees by reflection only through perceive's world (no tuning).
  - Light (done, branch nightSight): ai/perception.js ambientLight read world.ambient, the air
    temperature (°C), as the light, so every agent saw as far by night as by day (and a frosty
    noon, under 0.15 °C, counted as night: the squads went to thermals). Now the light at a point
    is the sky's (w.skyLight, sim/lights.js: the sun's height, the moon by its phase and height,
    the cloud cover; underground none), a third of it indoors (under a ceiling), and the local
    lights near it (w.lightPts, rebuilt 4× a second: the fires from the burn pass's samples, the
    wall torches and candles, the lit lamps, muzzle flashes, a glow outside a lit room's windows;
    the flood lights, out with the power, the flares and the cars' headlights as beams). The naked
    eye keeps ~0.4 of its range under a full moon, ~0.1 on a moonless night (lightK, nightSight 0
    for men and guards: it was 1, no loss at all); night vision (kit.nvg) keeps 0.8 of what the
    dark takes, thermals and a camera's infrared all of it. The squads see each man by the light
    on him (no flat 12 m "dark" visibility: the host's lightAt), the guard teams have their torches
    on at night (a man with night vision keeps dark), a plain guard too (ai/enemies.js
    guardLight), and in the dark they hear 1.25× further (NIGHT_EAR). glass.js and the cameras use
    the same light. Left: the furniture lamps do not go out with a cabinet's power (only the flood
    lights it feeds do); the lights are not occluded (a lamp behind a wall lights the other side
    through LIGHT.through, ~1/8, whatever is between); a fire's light is by burning voxel counts,
    not its flame size; an indoor world (sky: false) is lit day and night; explosions give no
    flash; the player's own view of the dark is the renderer's (no tie to these numbers); a scene
    with view.dark (the catacombs) counts as underground: no moon (windowEntryNight is outdoors
    now, under its night sky: branch night2).
- **Objects: security cameras and their power.**
  - Cameras: CCTV cameras are mounted at angles on walls, poles and ceilings. Kinds: a fixed
    directional camera (a view cone), a pan camera sweeping its arc, and an omnidirectional dome.
    What a camera sees goes to a guard's monitor or the server, so guards are raised on what it
    sees (it is a sense, like the agents' senses).
  - The wiring behind them: each camera is cabled to an electrical power cabinet and to a server
    or recorder in a server room. A camera stops working if:
    - its cable is cut;
    - the cabinet's power is cut by an agent or by you (a switch, cutting the main cable, a shot
      or a charge in the cabinet);
    - the server room is destroyed (fire, explosion, sprinklers, the servers shot);
    - the camera itself is broken. Cameras come in hardening classes (plain, vandal-proof dome,
      armoured housing), so one round breaks a plain one and not an armoured one.
  - Power and the building: the cabinet also feeds the building's lights. This builds on the
    existing wire cutting (src/ai/wireCut.js) and the batteries/electrics in sim/batteries.js.
  - Built (branch surveil; the scenario `surveilPost`; test/surveil.test.js): models/surveillance.js
    (cctv: fixed / pan / dome on a wall, a pole or a ceiling, hardening plain / vandal / armoured;
    powerCabinet with its switch, main cable and lit group; serverRack with analytics or not;
    monitorWall; mirror; guardedOffice). sim/surveil.js: the cameras look with perceive (IR while
    powered, through glass), a guard at the monitor wall raises the guards in ~1 s, a server with
    analytics in 3 s, else only recorded (alarms.js sendGuards, now exported); every way of killing
    one (its cables run down the pole / along the wall, cut by cutCable or a round within 4 cm;
    the cabinet's switch, main cable, rounds, a charge; the server shot, blown, burnt over 75 °C,
    soaked by a sprinkler for 3 s; the camera by HARDENING against each round's energy, a blow, a
    blast); the cabinet's lamps go out with it; the guards notice a dead feed on a watched monitor
    and a power cut. ai/darken.js: a squad whose objective is watched cuts the power at the
    cabinet, or shoots each camera from a spot out of its view, or cuts an armoured one's cable,
    holding its threat meanwhile. Drawn: render/surveil.js (housings, the pan head turning, the
    LED; the monitor wall's feeds rendered to texture from each camera: 512 px at 15 Hz on ultra
    down to 96 px at 1 Hz on lowest, 1–2 a frame).
  - Left: the cables are not drawn; a camera has no way to be covered (a bag, paint); the darken
    drill stops at contact and only tries again after 45 s; in the scenario the team is often seen
    first through the lit guard room's window (that was the squads seeing as far by night as by
    day: the light now fixed, see "Light" above; headless, the first contact is still at ~4 s,
    now a guard's torch sweeping over the team at ~36 m, and the team seeing the guards' torches:
    the team's start or the guards' round wants moving); monitors are on the server's power, not the cabinet's; the feeds skip post-processing
    (no CCTV grain); no UI to switch a cabinet or cut a cable as the player (E at it) yet.
- **Vehicles: exhaust fumes and a car in winter.**
  - Exhaust fumes by the weather: a running engine gives off exhaust at the tailpipe, warm and
    moist, into the air simulation. In freezing air it condenses to a thick white plume that
    hangs and drifts with the wind; in mild dry air it is nearly invisible; in rain and damp it
    lingers low. A cold engine fumes more than a warm one, an idling car leaves a cloud behind it,
    and a revving one puffs. Diesel smoke is darker under load. The fumes are a heat and smoke
    source like the others (sim/simulation.js), so they fill a closed garage. Cars have only the
    exhaust's sound today (audio/carSound.js).
  - The car in full winter: a parked car gathers snow on its roof, bonnet and glass (sim/snow.js
    lays snow on the world, not on cars yet), or rime and frost over the body and the windows
    after a clear freezing night (sim/ice.js, weather.js). The glass is then blind: frosted
    outside, misted inside.
  - Clearing it: the heater warms the interior and the glass, so the frost melts from the vents'
    side outwards and the mist clears; the heated rear window clears in lines. Washer fluid and
    the wipers clear the windscreen (water sprayed on freezing glass can freeze again), a scraper
    by hand clears a patch, and warm water poured over it melts it. Snow slides off the roof when
    the car brakes or warms, and blows off at speed. The engine's and the exhaust's heat melt the
    snow on the bonnet and under the tailpipe. Agents clear their glass before they drive, or
    drive half blind.
  - It follows the quality tiers: the frost pattern, the snow layer's shape and the plume's
    detail scale with the hardware.
  **Built (2026-11-25, branch winterCar):** sim/exhaust.js, sim/carWinter.js, render/carWinter.js,
  models/garage.js, the scenario `winterMorning`, test/carWinter.test.js (13 tests).
  - Exhaust: every running engine of world.cars (cars, the SUV, vans, trucks, a hybrid's engine
    when on; not an EV) puts its exhaust into the air grid at its tailpipe each heat step: heat
    (a third of the fuel's), water (1.35 kg a kg of fuel, more from a cold engine), soot (a
    diesel's by its load and on a rev, dark), its oxygen used; its fuel flow is the engine's own.
    So the fumes drift and rise with the air and fill a closed garage (warmer, fumes and steam
    up, oxygen down: tested). The engine's coolant warms (c.engineT) idling and driving, cools
    stopped. What shows (plumeMist): the gas's mixing line into the air over saturation, as
    render/breath.js does it: thick white in a frost, next to nothing warm on a mild dry day,
    some lingering in damp; a cold engine's shows more. The city's traffic further off (lane
    positions only) gives off its own (src/city/life.js trafficExhaust). The snow under a
    tailpipe melts.
  - The car in winter: each pane (windscreen, rear, sides) a grid of cells with its temperature,
    frost, glaze, snow, a wet film (with its antifreeze) and mist inside; the cabin's air
    (temperature, vapour); snow depth on the roof, bonnet, boot; rime on the paint. A clear
    freezing night frosts it (the sky takes the glass below the air's frost point), a cloudy one
    does not; snow lies on it parked; breath mists it inside (what the cabin's air cannot hold
    condenses on the coldest glass). The world's snow field no longer lies on cars (their own).
  - Clearing: the heater off the coolant (a cold engine blows cold) clears the screen from the
    vents up and the mist; the heated rear window clears in lines; wipers and washer fluid (winter
    fluid dissolves frost; plain water or summer fluid on freezing glass glazes it); a scraper's
    patch; warm water poured melts, then glazes over; roof snow slides forward onto the screen on
    a hard stop, slides off a warmed roof, blows off at speed; the engine melts the bonnet's.
  - What a driver sees (sightOf): an AI driver sees obstacles later, creeps half blind
    (blindSpeed) and waits up to 90 s nearly blind for the heater. A man walking up to drive a
    frosted car (sim/occupants.js) first starts it with the heater and rear window on, brushes
    the snow off, scrapes the screen from both sides, the rear and his side window (the clip
    `scrapeGlass`), then gets in (params.clearGlass 'none': he drives off half blind). A car's
    crew can be civilians (params.crewKind 'civilian'). Scene params: frost (auto, light, heavy,
    none), snowOnCar, engine 'running', engineWarm, heater, rearHeat, screenwash.
  - Drawn: the panes' state as a small texture under a procedural frost shader (feathered
    crystals; mist a milky veil, nearer seen from inside: the player behind the glass sees as
    little as the AI), snow cushions on roof, bonnet, boot (rime the same sheet, thin), plume puffs
    (white, grey to black with soot) drifting with the air's wind. Tiers (render/quality.js):
    frostRes 5/4/3/2/1 octaves, carSnowSeg 28/20/14/8/4, plume 2400/1600/900/400/160 puffs.
  - Fixed (branch creatures5, the verify7 shots): the land round the winter yard was a dark brown
    band of earth: the edge ground (render/edgeGround.js) now whitens with the scene's live snow
    cover (render/archipelago.js SNOW_COVER: it melts off out there as in the scene), in its
    hollows first, its plane raised by the snow's depth along the edge (test/edgeSnow.test.js).
    The sight in the running cars stayed at 0.06..0.12: the van and the garage car had no one in
    them, so no heater (a car left running to warm up now has its heater on, params.heater 'off'
    to keep it off), and the garage car had the night's snow on its glass (a roofed car gets
    none). The white car's heater clears its frosted screen over ~5 minutes from a warm idling
    engine (sight 0.25 at 3.5 min, 0.55 at 5, 0.8+ by 10-15); the mist stays off with the heater
    on and comes back with it off and people breathing in it (test/carSight.test.js). Left: the
    cabin overheats with the heater left on (no thermostat: 45 °C after 15 minutes); the edge's
    plane keeps the starting snow's height when the snow melts (a few cm proud of the bare ground).
  - Cost: 0.13 ms a car a heat step for its winter (skipped for every car above 8 °C with none
    yet), ~1 µs its exhaust; the drawing two draws a car (panes, snow) and one for all the puffs.
  **Built (2026-11-25, branch cars2): shaped bodies, the frost art pass, the plume.**
  - Every plain car of world.cars (the `car` model, parked or driven; a jeep, a van, a truck by
    its size) is drawn as a shaped body over its voxels (sim/carShape.js its lines: family from
    length/height: sedan, SUV, van, truck; render/carShape.js the loft: bonnet, raked windscreen,
    glasshouse leaning in, roof, boot, wheel arches, lamps, grille, plates, mirrors, handles, the
    seats and dash through the glass, clear-coated paint; four wheels turning and steering). Its
    voxels are hidden under it standing too (w.carShapes: sim/cars.js restamp; a never-moved car's
    owner cells by render/cars.js) and keep the physics: where they are gone the body is dented
    in (render/crashDamage.js deformBody with a dent per voxel), its glass gone where its glass
    voxels are, its paint burnt per vertex as they char; while it burns, or once most of it is
    gone, its voxels show instead. The rime on its paint is the paint's shader (what faces the
    sky). The luxury SUV, the tank, the rocket truck and the bikes keep their own meshes.
  - Winter on them: the panes (sim/carWinter.js winterPanels) are the shaped glass's (trapezoids:
    the raked windscreen, rear window, side windows), the snow cushions follow the roof, bonnet and
    boot lines; the crash's windscreen (sim/crashGlass.js windscreenOf) is the same pane.
  - The frost: fern frost (render/frostCrystals.js: feathers grown from scratches and specks,
    each texel when it grew), shown as far as the frost has grown (from the frame in and the
    scratches out, thicker at the foot), a patchy frosted sheen and the hoar's fur, lit by the sun,
    glints in a low sun; the scraped patches ragged with the blade's lines (P.scr). Tiers:
    frostTex 1024/1024/512/256/128, a second finer layer on frostRes ≥ 3.
  - The plume: braked from its jet, riding the air's horizontal wind (topped up to the weather's
    where the ground cells are calm; the air's updraft over the warm pipe mostly ignored), each puff
    curling, its warmth's rise fading in ~1.4 s, growing and thinning: it drifts downwind low.
  - Tiers: carBody 2/2/1/1/0 (finer sections; clear coat from 1). Cost: a body built in ~6 ms
    (cached by size: 0.3 ms), ~1600 vertices, 7 draws a car (paint, glass, detail, four wheels;
    a parked car was in the voxel mesh before: 7 draws more each); its voxels looked at twice a second (~0.15 ms a car at 0.2 m voxels); a yard's
    never-moved cars' cells found in one pass. test/carShape.test.js (6 tests).
  **Left:**
  - The city traffic's lofted bodies (render/carBodies.js) get no frost or snow. A van's or truck's
    glass is opaque-ish over its solid box (no cab interior: its driver unseen). Lamps on the shaped
    bodies do not light up when running. The doors do not open on a shaped body (the boxy mesh's
    did). Holes burnt through a panel show as dark dents, not holes.
  - No player controls yet (wipers, washer, heater, a scraper in hand: the functions are there);
    no brush clip of its own (the scrape clip does); the snow sliding off is not drawn falling
    (its events are in c.winter.events / chunks).
  - Seen in the browser (cars2, winterMorning, high tier; shots in the agent's cars2-shots): the
    shaped cars, the half-scraped windscreen (ragged patches, feathers, the blade's lines), the
    fern frost on the side windows, the plumes drifting low downwind along the cars. Still: a
    windscreen under deep snow reads flat white close up (a fix for full cover went in after the
    last shot: to check); the frost's sun glints not seen (the sun behind the camera's cars);
    the driver's scrape pose reads weakly; the blue car's `sight` stays ~0.01 while it drives off
    (its mist inside? sim/carWinter.js sightOf: to look into). The scene takes ~3 min to be
    ready on this machine: the driver has scraped by then (shots held the sim: fire.state.running).
  - Hot water on very cold glass does not crack it; the exhaust gives no CO of its own (only the
    oxygen it uses); a garage's fumes do not yet hurt the people in it.
- **Vehicles: the ground, the weather and the slope under the wheels; the wind on the car.**
  (The request: "terrain impact on the wheels, snow coverage and ice making it slippery, uphill is
  tougher, and the weather's impact on steering: high side winds can push cars from the road".)
  **There already (before 2026-11-25):** sim/groundContact.js: μ per surface (asphalt 1.0, rock,
  gravel, dry and wet soil, turf and wet grass, mud and soaked mud, sand, ash, snow, frozen ground,
  lake ice 0.1), a wet surface and a water film (aquaplaning), Bekker sinkage and rolling
  resistance, ruts, snow packed under the tyres and ploughed by the belly, getting stuck; the tyre
  model's wheelspin and drift (sim/carPhysics.js: per-axle slip, friction circle, ESP); the
  engine's torque through the gears with the automatic's shifts, and the slope's pull (the old
  model's and the rigid-body core's gravity), so uphill was already slower; c.ground for the HUD
  and the sound.
  **Built (2026-11-25, branch carDynamics):** test/carDynamics.test.js (9 tests).
  - Surfaces: laid stone (stone, brick, ashlar: cobbles / setts 0.85, wet 0.5) and tiles (0.7, wet
    0.35) apart from tarmac; slush (snow thawing under warm air or rain: 0.3, heavy, planes above
    ~40 km/h); hoar frost (0.3); black ice and freezing rain's glaze (0.1, wet 0.05). The city's
    drawn streets are concrete voxels (asphalt, paving by colour): tarmac's grip.
  - Tyres (params.tyres): all-season (the default), summer (worse on snow and ice and in the cold),
    winter (×1.35 on snow, ×1.3 on ice), snow chains (×1.9 snow, ×2.6 ice, ×0.8 on a dry road;
    an AI keeps under 50 km/h). params.mass (empty) and params.cargo (kg) for vans and trucks.
  - Split μ: each axle's longitudinal force shared between its wheels by their grip near the
    limit: braking with one side on ice yaws the car towards the grippy side (a spin without a
    correction); a driven axle's open differential gives the torque the slippery wheel can take
    (traction control brakes it: half back).
  - sim/roadIce.js: per column open to the sky, its top's own temperature (the air, the clear sky,
    the sun, the ground's warmth under a road; a bridge's deck has air under it instead: it cools
    further and faster), its water (rain, melt, weather.roadWet), black ice where that freezes,
    freezing rain's glaze on everything (weather.freezingRain: rain at sub-zero; or rain on a road
    still frozen), hoar frost under the dew point; it melts and dries. It starts in balance with
    the scene's weather (the night's frost there). Snow lying on roads by depth is the snow field's
    (sim/snow.js, packed into tracks by the tyres); snow thawing turns to slush under the wheels.
  - Uphill: tested: a car slows on a 12 % grade, a truck with 20 t on crawls up in a low gear
    (its automatic changing down), on an icy hill (μ 0.1 < 12 %) not even a 4×4 gets up (the wheels
    spin, it slides back), on chains it climbs; braking down a 6 % icy grade takes > 1.8× the
    flat's distance (on a dry road about the same).
  - The wind on the car (sim/carWind.js → carPhysics aeroForces; physics/carCore.js puts it on the
    body at its centre of pressure): the weather's wind at its side's height (sheltered under a
    roof), gusts of its own (±15 %, ±30 % when changeable, ±10° in direction) on the drift's; the
    drag from the relative wind (head and tail winds), the side force (side area × 0.9 car / 1.25
    box) at its centre of pressure (a car's ahead of the middle: the nose pushed downwind; a box
    van's near it), its rolling moment (a gale's gust of 30 m/s tips an empty box van at 72 km/h; a
    20 m/s one leans it), lift (small). A van at 72 km/h in 25 m/s side wind drifts > 1 m in 5 s
    with the wheel straight, on ice off the road. c.wind: { x, z, speed, rel, cross, side, beta,
    gust, lean }.
  - Drivers (ai/carDriver.js roadSense): the grip they see (snow, slush, frost, a glaze, a wet
    road), not black ice until it bites (a slide: they slow for the next 30 s); ~6 + 30·μ m/s on
    it (ice ~30 km/h, snow ~45), bends and braking by μ, slower down a slippery slope, slower in a
    side wind that leans on the car or pushes it near its grip; the wheel held into the wind (the
    crab angle's difference of the axles' slip) and the line kept (no world: the straight line
    from where it starts); 'lost control' logged when it slides past ~25°. The city's traffic
    (src/city/traffic.js roadCondition, every 5 s): the grip at a dozen lane points: slower (to
    ×0.45 the road's speed), longer gaps (to ~3 s), gentler; a strong side wind's gusts nudge the
    cars across their lane (high-sided more); those near you under the dynamics feel the real wind.
  - c.ground adds: label (the worst wheel's: black ice, slush, packed snow...), wheels (each one's
    kind), mixed, muMin, grip, blackIce, bridge, surfT, snow, water, grade, tyres.
  - Hills: a coarse grid's terraces (voxels > 0.2 m) are driven as the slope they are (sim/cars.js
    smoothGround: each cell the mean of the 5 × 5 columns of the same slope, cached), so a car
    pulls up a hill of 0.5 m voxels from rest; the AI's probe for walls follows rising ground (a
    hill is no wall), and its map no longer takes the hollow inside a terrain's shell for the
    road (ai/carDriver.js navCell).
  - Scene `winterPass` (0.25 m voxels, 150 × 30 m): a mountain road at +0.5 °C, wet from the night,
    a gully bridged (black ice on its deck only), a hill (14 %) with a drift of slush on its top, a
    gusty 11 m/s side wind (changeable); a car on winter tyres, an empty box van and a truck with
    18 t on lapping it; yours on chains. Run in node: the car climbs the hill, slows in the slush,
    comes onto the bridge at ~9 m/s, slides on the black ice and spins against the parapet (it
    backs off and tries again: slowly, on ice).
  **Left:**
  - Not yet seen in the browser: on the loaded machine the GPU headless page of `winterPass` was
    still loading after ~5 min (two tries); the scene runs in node (see above).
  - The road ice is not drawn (black ice is unseen anyway; a glaze's shine, frost's white on the
    road and slush's grey are not); the HUD does not show c.ground.label / c.wind yet; the car
    sound does not use the wind (its roar) or the slush.
  - The SUV (sim/suvDynamics.js), the bikes and the tank do not take the wind or split μ (the
    SUV has per-wheel μ already); a parked car asleep is not blown (only one being driven).
  - The car's body still meets a terrace's corner on a 0.5 m grid now and then (stuck on a hill
    top's edge in a run); the grade felt on 0.5 m terraces wavers. A car spun on the bridge's ice
    takes long to get off it (backing out on ice).
  - No salt or gritting; snow ploughs; packed snow does not polish to ice under traffic; an ABS
    (the brakes lock: a spin on split μ is the no-ABS car's).
  - Aerodynamics are a flat-plate model per car (no yaw-angle curves, no shelter behind a truck or
    in a cutting; a bridge's exposure not raised).
- **Sound: wooden floors creak.** Wooden floors, stairs, decks and boards creak and squeak under a
  step, even when someone walks silently. The creak depends on the board (old or new, loose or
  nailed), the weight and the step. It is heard by agents as a noise (a sneaking man can be given
  away by a loose board) and drawn in the sound mix. This builds on src/audio/physics.js and the
  agents' hearing.
  - Built (2026-11-25, src/sim/boards.js): the wood a floor is laid of creaks (wood, oak, pine,
    willow, planks, parquet; not bark, dead branches, steel decks, stone or earth). Each board (1.6 m
    along the run, 0.2 m wide; w.boardAxis) has its own character from where it lies: age, loose
    (12 % of them) or nailed, its pitch and ring, a nail's squeak; setBoard puts a known loose board
    in a scene. Wet boards (the voxel's moisture) swell tight and go quieter, frozen ones (its
    temperature) creak sharper with a tick. The step (crawl, sneak, walk, run, sprint, land, shift)
    and the weight (a man and his load, an animal, a ladder's foot: weight kg) set the chance and the
    level: sneaking is quieter and rarer, never silent; a loose board creaks every step at a walk,
    ~90 % sneaking, the same voice each time, heard 2-3× further than his sneaking step. A man who
    felt a loose board give (m.knownBoards, the player's too) treads its nailed edge the next time
    he sneaks over it (a third as often, 8 dB quieter). Wired: the soldiers' footfalls (ai/squad.js,
    host.creak in sim/simulation.js), their weight shifting standing still (every 3-9 s), the
    player's steps (walk/walk.js), landings and rolls (sim/impact.js bodyLanding). Heard as a noise
    'creak' (level, place) by the guards and the squads (their own side's ignored, as footsteps);
    a guard 9 m off goes to look at a loose board a sneaking man stepped on. The mix
    (audio/footsteps.js creakVoice, audio/sound.js creak): a sawtooth stick-slip through the
    board's ring, gliding with the weight; by the tier (render/quality.js creakDetail 0-3: a band of
    noise, one glide, the slip in pulses with the nail's squeak and a loose plank's knock, frost's
    tick; creakVoices 2-8 at once). Cost: a hash and a lookup per step on wood (~2 µs), nothing on
    other ground. Tests: test/boardCreak.test.js.
  - Left: the frigate's decks at sea are not voxels (her walk surface is not reported as wood, so
    her crew and a boarding party do not creak yet: a host.surface of 'oak' on her decks would do
    it); her crew (ship/crew.js), the guards walking alone (ai/enemies.js) and the animals
    (sim/animals.js, dogs, horses in a stable) make no footfalls, so no creaks; ladders have the
    weight rule but no caller; the player standing still does not shift his weight; a sneaking
    agent treads a known board's edge but his path does not yet go round it (a path cost on
    m.knownBoards); stairs are boards by their material only (no stair's own groan).
- **Demo movie: the office building and the lab.** A second showcase film after the frigate
  intro, made with src/cinema (director, sequence, lens) and src/story. It combines most of the
  above with existing features:
  1. A highway in mist and rain: a van with soldiers drives along it. The camera rides with it,
     with the wipers going and spray off the wheels.
  2. The van arrives at an office building and the soldiers get out.
  3. One of them radios the helicopter, and the camera turns to it as it comes in.
  4. A team fast-ropes from the heli onto the roof. They take positions at the roof's sides,
     rappel down the facade, break the glass (one window with a glass breaker, one by swinging
     in) and go in.
  5. Inside, we see a gunfight and close combat in the hallway and the rooms.
  6. The camera goes back to the other team. It follows them across the car park; they place a
     C4 charge on the door, blow it and go into the building.
  7. A fight in a lab:
     - gun combat through the halls and close combat in a room;
     - one man thrown over a desk;
     - things spilt and broken: glassware, chemicals, screens;
     - gas released through the vents (it spreads in the air simulation, and the men put on
       masks or choke).

     Also seen along the way:
     - the security cameras watching them, and the team cutting their power;
     - a man reporting a blocked way;
     - a laser-marked target called in;
     - a flare fired for help;
     - creaking floors.

  This needs an office building with floors, rooms, glass facades, a car park and a highway place
  (the city's layout has offices and highways to build from: src/city/layout.js, cityPlace.js,
  furnish.js), and a lab room with furniture and spillable chemicals.
  **Built (2026-11-25, branch officeMovie):** src/office/ (officeScene.js the world, officeMovie.js the
  director, officeScript.js the beats and shots, officeStage.js headless, officeFilm.js the browser's),
  models/officeBlock.js, ?scenario=officeMovie, ▶ Play the office raid in the Movie panel (the intro's
  player, src/intro/introPlayer.js, now takes a film: director, script, sound), test/officeMovie.test.js
  (8 tests). The film runs ~4 min 45 s: motorway 0–32 s, arrival 32–62, the call 62–79, the roof 79–118,
  upstairs 118–162, the car park 162–208, the lab 208–284 (the roof and the call end on their events).
  - The world: a world of two places in the rain at dusk. The motorway (400 × 40 m, 0.5 m voxels): dual
    carriageway, median barrier, masts, guard rails, a gantry, oncoming cars (AI-driven). The office (56 ×
    48 m, 0.25 m): a two-storey block with a lab wing (models/officeBlock.js: lobby, security room with
    the monitor wall, server room, lab store, lab office, the lab with benches, chemical shelves, a fume
    hood and three ceiling vents; upstairs six offices off a parquet corridor, barricaded at its east end;
    a locked steel lab door; a plant room on the roof), 37 tempered windows, six cameras on Cabinet A
    (outside, feeds the office lights too), the lab's own Cabinet B, the recorder, nine guards (one team),
    squad Bravo (masks, flare gun), the van, parked cars.
  - Lab things as furniture bodies (models/furniturePieces.js): flask, beaker, reagent bottle (glass, with
    a liquid: broken, they spill: a stain decal of its colour, drops, a 'spill' event), monitor (its screen
    cracks), lab bench, chemicals shelf (bottles on it as bodies).
  - The director: the cast are the world's own soldiers and guards taken into the film (actTask 'film');
    a squad with a man in the film does not step its own AI while he is (it ordered a fall-back once).
    Left to the systems: the van's driver, the helicopter's pilot and its fast-rope insert onto the roof,
    the men on the ropes (rope.js window rappel: the breaker placed, the swing in feet first), the C4 act
    (sim/acts.js c4Breach), the masks (sim/gas.js). Ordered by the film: rounds (sim/wounds.js shoot: red's
    miss), blows and throws (ai/melee.js; the throw over the desk lands past it), deaths, the glass broken,
    the power cut (switchCabinet + main cable: the cameras dark, the corridor feed dies on screen), the
    laser mark (markTarget, a film-held dot if the designator refuses the window) and the door gunner's
    burst, the flare, the blocked way (reportBlocked), the gas (into the air grid at the vents, with a
    little tinted smoke to show it). Security-camera shots: black and white, grain, barrel distortion, dead
    without power.
  - Also: rain on a car's glass and its wipers drawn (sim/carWinter.js glassInRain, render/carWinter.js:
    two blades while they run); spray off a rain-wet road at speed (sim/groundContact.js); a gas mask drawn
    on a man with his on (operator/rig.js setMask).
  - Costs (node, 0.2 s steps, loaded machine): motorway ~40–100 ms, the office beats 10–25 ms (place held),
    the lab ~60–150 ms (its air runs for the gas, and gas forces the CPU air solver: sim/gpu/gpuAir.js).
  - Seen in the browser (GPU headless, the figures still the stand-ins in most): shots in
    officeMovie-shots (the wheel, the van from behind in the spray, the car park camera, the rappeller at
    the window, the window after the swing, the corridor fire, the C4 on the door, the lab office, the lab
    in gas).
  **Second pass (2026-11-25, branch office2):**
  - Jumps land on their moment: the director's jump(beat, at, stepWorld) / playTo(at) play the beat on
    with the beat held (its early end and its length wait), `at` in s or a shot's key
    (fire.intro.jump('roof', 'breaker'); fire.intro.playTo('swing') on from where it is, for stills one
    after the other). Shots can be cut on the film's own events (on/off: the roof's ropes, edges, facade,
    breaker, swing and glass; the arrival's doors as the van stops; the car park's charge and smoke), so
    they wait for the world (a rope's descent, a charge) instead of a fixed time. The player holds the film
    and the world (src/intro/filmHold.js; main.js holds the world while fire.intro.holding) after a jump
    and when the film moves place, till the scene is all in (main.js sceneReady: the surface, every program,
    the full figures), at most 25 s on a move, 120 s on a jump; jump(…, { still: true }) holds till
    fire.intro.resume() (a capture). A car park jumped to again: the charge of the jump before taken away.
  - The white silhouettes after the jump to the office were the stand-ins (render/asyncCompile.js: a mesh
    drawn plain while its program compiles, the new place's): unlit at a fixed 0.6 of their colour, at dusk
    with the film's +1.1 EV they glared white in the bloom. Now lit like the scene (standInScale: the view's
    hemisphere, sun and environment light, the material's own texture with it); and the hold keeps them off
    the screen anyway.
  - The helicopter modelled (render/heliMesh.js, every helicopter of the game): a lofted fuselage of
    superellipse sections, open at its doors, its cockpit glazed (cut from the same skin, frames on it),
    painted with panel lines, rivet rows, access panels and grime (a texture made in code), lined inside;
    sliding doors from the skin with their windows and rails; engine cowlings, intakes, exhausts turned
    out, the gearbox fairing; tapered blades with swept, painted tips and a blur disc at speed
    (rotorLook), the same for the tail rotor; a swept fin, the stabilator, skids on bent tubes, steps,
    navigation lights and the beacon. As fine as the cars' tier (render/quality.js carBody).
  - The office's finishes (render/officeDress.js, the officeBlock's prop): precast facade panels with their
    joints and a band at the slab, window reveals and aluminium cills, the entrance's glazed doors and
    canopy, the lab door's frame, the roof's membrane, coping, louvred plant room, units and vents; inside
    plaster walls with skirtings (the lab and its store white), suspended ceilings with light panels (out
    with their cabinet's power), carpet tiles, porcelain in the lobby and corridor, the lab's epoxy with its
    aisle line, the server room's raised floor, oak upstairs, door frames and the doors open against the
    wall. Tiles (≤ 0.5 m, one instanced mesh a kind, one program), each snapped to its voxels' real face and
    gone with them (a blast, a burn). The car park's asphalt and bays, lawns and paths are laid in the
    ground (models/voxelizer.js: a primitive inGround may write the world's bottom layer; the road model's
    inGround and surface).
  - The motorway: its carriageways, median, gravel strips and wet grass verges laid in its own ground
    (no longer concrete a voxel up); sodium lanterns lit on the masts (flood lights), the cars' head and
    tail lights glowing while their engines run; the van's cab open behind its glass (the driver and his
    mate seen behind the wipers: render/carShape.js vanCab), car glass no longer a mirror (metalness 0: the
    dusk sky had glared white off the windscreen). Hit marks stand a little further off their face (over
    the office's tiles).
  - test/officeJump.test.js (8): a jump to each beat's key moment lands on it (its shot on, its event
    under way), a second jump to the car park, the hold on a jump and on the move to the office, the
    stand-ins' light and the office beats' exposure, the helicopter's parts, the van's open cab, the
    office's finishes (on their faces, one program, gone with their voxels, the light panels on the power),
    the motorway's ground.
  **Left:**
  - Seen in the browser (GPU headless, full figures, every beat's key moment taken by its shot's key:
    office2-shots: before-*.png the first pass's, A-/B-/C-/D-/E-*.png this one's): each jump landed on its
    moment (the roof's ropes, edges, facade, breaker, swing and glass; upstairs; the car park's laser,
    cabinet, charge and smoke; the lab's benches to the red star). The motorway's wiper shot reads (the cab
    open, its pillars, roof and dash, no glare), the helicopter is a helicopter (loft, glass, skids, fin,
    the blur disc), the figures after the jump to the office are lit (no white), the facade's precast
    panels with their joints, the roof's membrane and louvred plant room, the corridor's plaster walls,
    door frames and ceiling grid, the CCTV feeds showing the ceilings. After night2's merge the motorway's
    dusk glared white (the beams in the rain, the view's night exposure on top of the film's +1.1 EV): the
    film's extra exposure is gone and the lamps softer; the tail shot still reads milky (the rain's beams
    and spray round the van's tail lights).
  - Seen wrong, not yet fixed: once (E-arrival-building.png, the office come back to after the lab and the
    motorway) the building was drawn without its finishes, the voxels' surface back (cause not found:
    the props kept or rebuilt on the place's return, or the tiles' voxel check after the lab's beat);
    the muzzle-flash shot was black (now exposed for the dark window, not seen again); the lab benches'
    shot had a door leaf in front of the camera (the leaves now on the other side, not seen again).
  - Looks still to check: the light panels' strength (1.6 emissive), the plaster scan on the facade
    (it read tan and blotchy on the concrete scan: now plaster, not seen yet), whether the hold reads as a
    freeze to a viewer (no loading mark on it), the driver behind the wipers (not seen in the open cab:
    the van's crew may sit lower than its dash). The lab in gas reads bright near the lamps. The tiles'
    edges at openings follow the model's numbers; a voxel's sliver of the old surface may show inside a
    window's frame.
  - The office's finishes are the office block's own (not a general facade system for the city's
    buildings); the doors drawn open never close; no stairs drawn (there are none).
  - Not jump-safe backwards: broken windows, the blown door and broken glassware are not restored when a
    beat before them is jumped to (the guards and the cast are).
  - No stairs: Hawk comes down to the ground floor between beats (a cut). The guards are puppets for the
    whole film (none fights on its own); the laser's fire mission does not strike by itself (the film's
    burst does); the gunner's pane is broken by the film before he fires.
  - The gas hardly leaves the lab (its doors' openings are low; it pools under the ceiling and vents out
    of the broken windows); the men's choking is a hit clip, no cough sound of its own in the film.
  - Sound: rain and wind beds, a crack per round, glass, the blasts; no heli rotor, no radio voices.

## Known shortfalls

- Tests that fail only on a loaded machine or in a long batch (they pass alone, 2026-11-23): riverPatrols "a day: both squads out at 08:00…" (random: a boar, the dog's search; dogs.js now keeps its goals dry, it still failed once in a batch beside a browser run), waveSpray "costs… per frame (the spray)" (13–35 ms against 16 with load), frigateCrew "a crew of 60… under a millisecond", forestCreatures "cost bounded", worldSurface's timing test, frigateBoarding "the men who go down fall as ragdolls…" (once, a fallen man inside her hull), sceneryPolish "the pasture: the herds keep to their ground…" (once in a batch), animalsHerds and introMovie cost bounds.

- The period figures (operator/garment.js: clothes drawn on the skinned body, faces painted): they are still the soldier's sculpt underneath, so a seaman's or a gentleman's legs keep a trace of the combat trousers' thigh pockets and knee pads (pulled in, not gone) and his feet the boots' shape (shoes and bare feet are painted on it); the shoulders are the soldier's (broad, padded); the coat's skirts are one skinned shell (no cloth simulation: in a deep crouch or a stride a thigh can show through); the folds are bump only (the silhouette is the body's); hats, kerchiefs, aprons, a woman's skirt and shawl are still rigid pieces on the bones; the eyes are real now at the full and game spacings (operator/faceRig.js: eyeballs, lids, the mouth cut; painted only on the far and low sculpts), the mouth's corners keep the sculpt's two small holes. A sculpt of its own for the bare body (no pockets, no boots, a neck and shoulders of a civilian, the real eye opening) would take these away. The clothed figure costs ~25 % more GPU time per covered pixel than before (figure lab, five figures filling the frame: ~57 → ~71 ms on the shared machine), with half the draw calls (81 against 172).

- The forests' creatures ([PLAN3 phase BO](plans/PLAN3.md#phase-bo--the-forests-creatures-a-giant-spider-monkeys-songbirds)): the monkeys steal nothing (you carry no small items); the giant spider walks straight over the ground (no path round rocks or walls), its feet find only the ground, the trunk it is on and its web (not branches), it does not leap from tree to tree; its web does not catch arrows or burn, a cocoon cannot be cut open; a person caught and hung in the web is devoured with no way out but someone shooting or burning it off you before; the bird and monkey sounds are simple syntheses. Not yet seen in a browser (the GPU headless Chrome was saturated: every capture timed out, an unchanged scene too): the spider's look, its legs' poses, the web's silk shading, the monkeys' skinned body and poses and the songbirds' coats are checked only in node (finite buffers, draw counts), so tune them on first sight (?scenario=spiderForest, the fog valley ?scenario=foggyForest); (test/scenes.test.js passes with the scenario.)
- The forest floor and its webs ([PLAN3 phase BP](plans/PLAN3.md#phase-bp--the-forest-floor-mushrooms-grass-wildflowers-and-webs-in-the-trees),
  ?scenario=forestFloor): the ground cover is not trampled (only the webs tear when walked through);
  the mushrooms and flowers do not burn as fuel (they wilt and vanish in the heat, the fire is the
  voxels'); no dew on the mushrooms and flowers themselves; the shade is the crowns' at the start (a
  crown burnt away does not move the mushrooms); webs are not rebuilt by their spiders after tearing;
  the scenery seen from afar (render/scenery.js) leaves the ground cover out; the great forest's
  webs and wildflowers and the showcase scene have only been checked in node: none of it has been seen
  in the browser yet (the close-ups of the mushrooms, the meadow and the dewy webs are still to take).
- The king's feast ([PLAN3 phase BT](plans/PLAN3.md#phase-bt--the-kings-feast-and-the-jesters-fire-show)):
  not yet tuned in the browser (the clips, the shots, the hall's light). The servants walk straight
  lines through the hall (not the voxels' paths); a servant's dish and jug, the minstrels' lute and
  tabor and the jester's torches are drawn at the figure, not held in its hands (no hand props on the
  figures yet). The guests stay seated through a fire in the hall (they flinch, they do not flee).
  The king's and the knights' dress is plain data (`FEAST_DRESS`), to be unified with the animals
  branch's king on his war elephant and its knights.
- The castle's court and approach ([PLAN3 phase BR](plans/PLAN3.md#phase-br--the-castles-court-and-its-approach)):
  not yet seen in the browser (every drawn piece, render/castleCourt.js, is built and stepped only in node). The castle's walls, towers and keep are still drawn as the smooth voxel surface, not modelled
  masonry like the court's pond, fountain wall and ditch. On an alarm the guard who raises the
  drawbridge is not seen walking to the windlass (a fit guard within 45 m is enough). The pond's level
  is kept by moving its top layer's mass (the surface drawn at the voxels' tops): a bucket or a fire
  does not show as a lower level. The bridge and the portcullis are worked apart; cars only drive on the
  bridge when it is fully down (it is voxels then; moving it is a walk body only).
- The intro movie (?scenario=intro, [PLAN3 phase BM](plans/PLAN3.md#phase-bm--the-intro-movie),
  [editor-and-tools.md](engine/editor-and-tools.md#the-intro-movie-srcintro)): seen in stills headless
  (the dock, the kraken, the wreck, the morning), not yet played through at speed on a GPU (the full
  figures; whether the smooth surfaces are meshed in time for a cut: a still taken too soon after a
  jump shows Wreck Point's rocks as voxels). Its sound (audio/introSound.js: each beat's
  ambience, the guns, the kraken) is synthesised and not yet heard; under each line a voice's babble, no recorded speech, and the dialogue box shows the lines. The passengers walk straight lines between
  their spots. The cuts hide the warping off the quay and the closing of the range (the ships are
  put there). The broadsides are scripted and the captains' own fire comes on top. The lightning
  bolts are drawn but strike nothing. Wreck Point is a separate islet: from its beach the isle
  is only its distant stand-in, and nothing takes you off it yet. Your walk-through figure is the
  walk's own, not the film's townsman.
- Hail ([PLAN3 phase BQ](plans/PLAN3.md#phase-bq--hail),
  [weather-sky-water.md](engine/weather-sky-water.md#hail-simhailjs-plan3-bq)): it falls straight down
  onto the tops of things (the wind does not drive it onto walls and windows); the cars' dents are
  data (`c.dents`), not drawn into the body; broken tiles fall as voxels (no tile shards); the AI's
  roof search is a straight scan (it may pick a roof behind a wall it cannot reach); a man under a
  crown counts as out in the open; not yet seen or heard in a browser (the machine was overloaded).
- Weather zones change rain, hail, fog, wind and temperature; the air grid itself keeps the world's
  wind (a zone's wind acts on trees and litter only).
- Models from real 3D files (PLAN2 L): no online source yet (Poly Haven, Sketchfab need an account or
  an API key; the library's Online sources area waits for one); a box or a hull collision is all of
  the one material most of the model is (voxelised keeps each part's); a model is one object (its parts
  do not come apart as objects of their own, only as its voxels' pieces); its shape is at most 64
  cells along its longest side; an OBJ's textures (.mtl maps) load after its picture is rendered.
- The frigate under way (src/ship/frigateWorld.js): the world changes place with her only when you
  are aboard (main.js `followShip`; watched from the shore she sails on in her own place, her bed
  outside its box the world of places' land: she touches and strikes another place's coast, but not
  its piers or other voxels); a fire aboard under way burns on her stashed voxels but is not drawn on
  her hull (its heat and smoke are: a heater over it); seen from far off her hull rides high with the
  keel showing and the frozen hull drawing shows dark gaps at ~280 m (still not looked into in the
  browser: the GPU browser shared with the other agents did not answer within a capture's minutes);
  her rigging's lines are kept 0.75 px wide and faded by their coverage (render/frigate.js
  `linesNoSparkle`), not yet seen in the browser.
- The kraken (sim/kraken.js, render/kraken.js,
  [walk-through-and-creatures.md](engine/walk-through-and-creatures.md#the-kraken)): a ship at her
  berth is taken off her voxels (getUnderWay) rather than crushed in them; a man it takes is held
  round the chest at its arm's tip (a ball joint to the tip, not the arm's coils round him) and only
  from her open decks or her boats in the water (not a w.floats boat's own crew, not a man aloft);
  its arms are kept out of her rig by a few capsules (each mast's pieces, the yards, one shroud a
  side for the fan: not every line, not the stays, the tops or the bowsprit) and out of each other
  point by point (a point between two of another arm's may slip through); its voice (audio/seaVoices.js) is synthesised, not yet heard in a browser; the roar the
  sound has (the dragon's): a kraken's own is left to the ship sounds' work; one kraken's swell and
  two on the sea at most (a swell over a wide ship lifts her columns, not her drawn wake).
  Its look (looked at in a look-development page with the creatures alone, the GPU Chrome too loaded
  for the full scene): where an arm coils round a mast tighter than it is thick its rings are squeezed
  flat on the inside, but the coil itself still shows the simulation's 2 m points as kinks (more
  points an arm, or a coil laid round the mast in the renderer, would round it); its eyes are
  mostly hidden behind its own arms from the scene's camera; the water running off its arms is
  strings and drops in one draw, no spray mist of its own (the splashes are the spray system's).
- Ballistics ([PLAN3 phase BN](plans/PLAN3.md#phase-bn--ballistics-ricochets-penetration-impacts-the-seas-sounds),  [physics-and-sound.md](engine/physics-and-sound.md#bullets-ricochet-penetration-embedding-simballisticsjs-plan3-bn)):  a round through a man is not continued (no over-penetration); the shotgun's pellets fly as one  round; arrows and the tank's shells keep their own models; the soldiers hold fire for a ricochet  towards their own men but do not yet bounce rounds round cover on purpose; a chewed-out block  falls as a broken pane does (no flying debris); the ricochet whine, the strikes and the sea's  voices (the chanty, the fiddle, the pawls, the kraken, the intro's ambience) not yet heard in a  browser (headless captures have no sound).
- The sea battle (src/ship/battle.js, [vehicles.md](engine/vehicles.md#the-sea-battle-srcshipbattlejs-srcshipshipdamagejs-srcshipnationsjs)):
  the shot holes are drawn over her side (decals standing out of it), not cut through it; a body on
  her deck stays where it came to rest (her rolling afterwards does not move it again), and a man
  knocked down gets straight up out of his body (no getting-up clip from where it lay); the
  boarders' jump and the line are keyed clips (their hands near the rail and on the zipline clip's
  line, not on the real rail or rope), the prisoners are put in their places (no walk there, no
  bonds); a fire at sea burns on her stashed voxels (not in the fire simulation's grid), its party four
  men (idle ones first, then sail trimmers, then the guns' crews: a gun crew's man taken to it is not
  given back to his gun's drill by the drill itself); the frigates make only ~3.3 m/s in an 8 m/s wind
  (all sail), so a forced board or ram from 400 m takes 4–6 minutes and a ship to leeward of her
  enemy cannot always work up the last 50–70 m to him (the weather gauge); a ship running from a
  threat in a gale may hang in a wear (she cannot bear away with her after sails drawing) — the
  flight now stays on her side of the wind and looks ahead for shoal water (steerClear); the sail
  tears are cut in the shader but not in the sails' shadow (the shadow is whole); off her place's grid a ship grounds on the world of places' land, not on
  another place's voxels (its piers); a ship fights one enemy (the first her lookout saw), no squadrons; the captain
  waits for the roll only when the guns are ready and bearing (the half-second tick: a roll seen at
  2 Hz); the drawn damage, the boarding clips, the prisoners, the pirates’ clothes, the ragdolls and the wad fires are not yet seen in the browser (node tests only: the captures timed out on the loaded machine; none of the drawing, the clips, the pirates’ clothes or the ragdolls has been looked at).
- The docks and the shipyard (models/docks.js, src/ship/shipyard.js,
  [world-and-places.md](engine/world-and-places.md#the-docks-and-the-shipyard-the-fantasy-world),
  [vehicles.md](engine/vehicles.md#the-shipyard-a-damaged-ship-mended-srcshipshipyardjs),
  [PLAN3 phase BL](plans/PLAN3.md#phase-bl--the-docks-and-the-shipyard)): the quay seen in the
  browser once, but the yard at work, a repair and the hull on the stocks getting on never (node
  tests only); the shipwrights and the captain give way to each other and to you but are the yard's
  own figures on its ways (not the voxel walkers, not hurt by fire or shot); a repair puts her voxels
  back, but a part of her hull's drawing gone with them is not drawn again; you hear the captain's
  talk with the master in the dialogue box but cannot answer; one ship in hand at a time; only
  frigates (open boats have no such damage); the far stand-in figure shows the apron and the coats as
  colours only; from the village the docks are the frigate's place's stand-in; the place costs
  ~24 ms a step in node (21 ms before the quay; its grid is 1.58 M cells for 0.86 M: the passes over
  every air cell are what is left of the difference).
- The frigate's crew (src/ship/crew.js, render/frigateCrew.js,
  [vehicles.md](engine/vehicles.md#the-frigates-crew-srcshipcrewjs-srcshipcrewclipsjs-renderfrigatecrewjs)):
  - some feet twist in the capstan's gait; the long staves (sponge, rammer, linstock, handspike, the
    bars) are placed between the hands, not parented to a hand bone;
  - the clothes on the bare body (the boatmen, the voyages' seamen, the taverns' keeper and locals
    in the `period` outfit, the shipwrights' aprons, the intro's `gentleman`:
    [people-and-ai.md](engine/people-and-ai.md#their-clothes-seamen-and-villagers-of-the-age)) have
    not been seen in the browser (node tests only); the soldiers of a squad in a boat and you are
    still the soldier's and the firefighter's figure;
  - until the bare body's assets have loaded, those who wear it are drawn as the far crowd's
    low-poly figure; its 'period' outfit (the keeper's apron, waistcoats, skirts and shawls) is a
    few simple pieces over the body, no cloth;
  - the seaman's body is sculpted from the soldier's held-rifle pose: his hands keep the gloves'
    shape (drawn as skin) and his boots stay under the outfit's bare feet or shoes.
- Open boats (src/sim/buoyancy.js): at 20 m/s the hull spray breaks ~80% of crests at full height
  (whitecaps cover ~10% at sea), each dumping 0.5–2 m³ aboard, so a launch lying beam-on goes over in
  13–65 s; the rowBoatHull floor is flat (no deadrise), so water aboard spreads with a wide free surface;
  in the browser the motor launch near the breakwater takes green water within its first seconds.
  In the page the moored launch swamps at wind 20 (5.5 m³ aboard, 65° by 57 s) while node on the same
  drawn ocean keeps it near 19°, and the motor launch rolls to 38° at wind 12 against 23–27° in node: the
  page still differs (hull-spray green water on the view's clock, or the 0.02–0.1 s frame steps).
- Wet wood burns too well: a dry surface burns on a soaked core and the burn rate has no moisture term,
  so test/vehicleBody.test.js's wet-boat check (wet < 0.3 × dry) passes at 0.2995 at yaw 0 (0.28–0.47 turned);
  a boat's 'wet' seal looks for liquid only within a cell or two at a restamp; cars carry no loose contents.
- The full test suite runs about 35–40 min; the tests that fail now and then are listed under
  *Verification* below.

## Performance

Whole steps measured in node with `node scripts/bench.js <scenario> [warm] [steps] [dt]` (see
[Performance and rendering](engine/performance-and-rendering.md#performance-only-what-is-doing-something-is-computed)),
in the last testing pass, on a shared machine under load (other agents' test runs at the same
time): the times swing by up to 2× from run to run, so compare runs made one after the other. The
scenes still too slow to play smoothly:

- **The heat step's whole-grid scans** (`perfThermo`: what woke, the connected air spaces, the
  heat arriving in sleeping air, the rain per column; [engine/performance-and-rendering.md](engine/performance-and-rendering.md#performance-only-what-is-doing-something-is-computed))
  were made cheaper with every field the same to the bit. Pinned to the performance cores, the
  old and new code alternated, the best of 2–4 runs each (ms a step at dt 0.2, the heat step in
  brackets; the machine was loaded and runs swung by up to 2×, so take differences under ~15 % as
  noise: the frigate is mostly its motion step):

  | Scene | Before | After |
  |---|---|---|
  | greatForest | 63.4 (54.6) | 58.6 (45.2) |
  | city | 35.4 (32.1) | 28.6 (25.0) |
  | city2 | 60.5 (61.4) | 38.9 (39.9) |
  | seaSpray | 51.1 (33.5) | 36.7 (23.0) |
  | furnishedHouse | 21.0 (19.3) | 20.4 (18.1) |
  | fantasy | 20.2 (11.6) | 16.8 (10.4) |
  | colossus | 26.4 (26.0) | 19.1 (18.9) |
  | frigate | 18.7 (13.1) | 23.5 (14.2) |

  The physics is unchanged: every field (temperatures, skin, moisture, flags, fuel, the air's
  fields, the oxygen spaces) hashed the same before and after 30–150 steps of the great forest, the
  orchard set alight (76 voxels lit; 4262 burning, 7177 charred, 14 burnt out, peak 1117 °C, the same
  in both), the furnished house, city2, seaSpray, the colossus and the frigate.

  What is left in the great forest's heat step (~45 ms): the air step over the awake cells and its
  sweep of every cell for heat arriving (~14 ms), the check of every air cell and solid for what
  woke (~10 ms: every one each step at 0.2 s steps, the guarantee that a change made from outside
  the step is seen within 0.2 s), labelling the air spaces again every other step (~6 ms: a moving
  body changes faces; an incremental labelling is not done), the rain (~5 ms), the solid passes
  (~7 ms), the snow (~2 ms). The air on the GPU is the next step ([In progress](#in-progress)).
- **The great forest** (`?scenario=greatForest`, `riverPatrol`): 224 ms a step at dt 0.2 (the
  `perf` work measured ~85–135 ms on a quieter machine; ~360 before it), ~59 ms pinned to the
  performance cores after `perfThermo` (above). Its trees no longer come loose at the start.
  In the browser (renderPerf, low tier, loaded machine) a frame moved ~25 MB to the GPU whatever the
  tier: ~12 MB of buffer uploads (the flames', spray's and smoke's pools uploaded whole: now only
  the live range, render/uploadRange.js) and ~12 MB a step of the GPU air solver's `writeBuffer`
  (src/sim/gpu/gpuAir.js upload). That was the steps the CPU took over (`cpuFrame`): the GPU's
  readback took ~350 ms on the shared iGPU, past MAX_GPU_WAIT, a third of the city's steps went to
  the CPU, and each dropped GPU step marked every mirror invalid, so the next sent all of them
  (29 MB, 123 ms in the city). Now the shadows take what came back and only the blocks that differ
  go; the faces and occupancy are compared only when `passVersion` changes.
- **The frame on the CPU** (`cpuFrame`, 2026-11-23): still far from 30 fps on the shared machine.
  Frame times in ms (mean / median) at medium, the movie held at the dock, two windows of 5–6 s
  after the figures were in; the old code (22d40dd) served beside the new and run in turn, the
  machine loaded by other agents (450 MB free; a window with a shader compile in it is left out):

  | Scene | Before | After |
  |---|---|---|
  | dock (intro) | 188 / 162 | 90–138 / 83–125 |
  | city | 124 / 109 | 102–104 / 90–93 |
  | greatForest (burning) | 228 / 239 | 210 / 219 |

  The other tiers were not measured again (a switch recompiles for minutes on this machine). The
  simulation in node at 30 frames a second (`bench.js <scene> 40 90 0.0333`, mean a frame):
  intro 35 → 22 ms, city 34–36 → 24–26 ms (the heat at 10 Hz while quiet); the great forest burns,
  so its heat steps at 20 Hz as before (node runs of it swapped: not compared). What went, by its share of the dock's frame: the near
  place's background meshing (11 % → 1 %), the surface's own meshing and shading (11 % → 1 %), the
  drawn parts' measuring (4 % → 1 %), the GPU air's uploads (5 % → 1 %); the great forest's heat
  step 32 % → 19 %. Left over, by their share of a frame:
  - matrices: `updateMatrixWorld` 2–7 % (the crew's rigs, the renderers' groups; the static props
    were not set to `matrixAutoUpdate = false` here);
  - the crew's posing (render/frigateCrew.js pose, operator/rig.js IK: ~5 % at the dock);
  - the GPU air's round trip (~350 ms, so ~1/3 of the steps still go to the CPU): a lighter
    readback (only the fields the CPU reads each step, the rest every few) or a longer wait;
  - the GPU air's compare of its ten uploaded fields with their shadows every step (`same`, ~5 % of
    the city's frame) and the merge after (~4 %): the CPU's writes to the air between steps are
    sparse, a list of the cells it touched would replace both scans;
  - `structure()`: every solid's flags and material looked at each step to find what falls or
    flows (4–13 ms a step in node: intro, city, great forest) though nothing does; a count kept by
    what sets F_FALLING / F_LIQUID or lays granular material would skip it (many writers);
  - the activity scans (sim/activity.js gasRows, solidsAt: 6–8 % of a frame);
  - the CPU air step's sweep of every cell for heat arriving (`exchange`, 4–10 ms when the CPU
    steps the air): two cells a compare was only ~30 % faster;
  - three.js's draw submission (setProgram, uniforms: 10–25 % of a frame) and native time
    (`(program)`, ~25 %): the draw calls, not this work.
- **The city** (`?scenario=city`): 89 and 63 ms a step in two runs at dt 0.05, almost all of it the
  world's own step, not the city's life, police or riot (under 1 ms:
  [people-and-ai.md](engine/people-and-ai.md#the-citys-police-and-riots)).
- **Motocross** (`?scenario=motocross`): 64–119 ms a step, the slowest 0.35 s (the 1.5 s spikes, a
  whole-world refresh every 50th step, are gone: the refresh is spread over the steps).
- **The rainy yard** (`rainyYard`): 33 ms a step (rain on solids at rest no longer wakes their
  blocks).
- **The sea battle’s and the kraken’s additions** (seaVisuals; measured with the machine at full load, so to be measured again): a boarding near the eye with its fallen falling as ragdolls was ~65 ms a step before the far-off ones were laid down at once (src/ship/deckRagdoll.js: physics only within 150 m of the eye, at most 4 falling a ship, 1/30 s steps); five bodies falling near the eye ~10–25 ms a 0.2 s step for the 1–2 s they fall; the kraken’s step ~0.95 ms at 1/60 s while crushing (was ~0.2–0.4); two ships in battle 7.1 ms a step (unchanged). The drawing: a torn sail’s holes ~3 ms once when its tear changes, the holes ~4 ms once when a mark is added, two draw calls for all holes, one for the ink; not timed in a browser.
- The frame time on integrated GPUs with the AAA look (render/worldSurface.js, render/post.js): being
  worked on (see *AV* above).
- Scenes to fix while there:
  - the great forest's opening camera sits inside a tree crown;
  - `riverPatrol`'s opening camera faces away from the camp
    ([PLAN3 phase AK](plans/PLAN3.md#phase-ak--river-patrols-in-the-great-forest));
  - the river camp fire's smoke is a large white cloud over the tents.
- While the figures load (render/enemies.js: the low-poly stand-ins, render/crowdFigures.js), a man
  thrown by a throw flies upright (one thrown out of a car is posed from his ragdoll's bones,
  `posePlain`; a seated or climbing man sits or climbs: only the hip-thrown are left).
- The full figures take minutes to come in headless on the loaded workstation (their sculpt's
  results wait for the page's main thread; [people-and-ai.md](engine/people-and-ai.md#while-the-figures-load-the-stand-ins-rendercrowdfiguresjs)):
  a still taken on a fixed time shows the stand-ins. Wait on `window.fire.figures().ready` (the
  capture helper's `FIGS=<s>`). (`opLoading` is reset 5 s after a failed load, and tried again.)
  (renderPerf: `ready` now false for a crew that has not looked or started loading
  (render/frigateCrew.js crewReady); `ms` says how long the sculpt and the compile took; the
  figures' programs compile before the first is drawn, the stand-ins meanwhile. The dock's
  shaders are much smaller (the point lights a loop, render/lightLoops.js; the library's sampling
  and the figures' noise loops bounded by uniforms) but a program still takes seconds on D3D.)
- The load time (Intel UHD, ANGLE D3D11, the workstation shared): the shader programs now compile
  in the background (render/asyncCompile.js, on by default; `?asyncCompile=0` for three's own
  compile-when-drawn), the loading screen held till the surface and the programs are in (main.js
  settleScene); the black/white surfaces of the first try were one stand-in shared by every
  material (its colour never uploaded again). What is left:
  - the full figures still come in 2–2.5 minutes after the page opens: their sculpt in workers takes
    ~60–80 s on the loaded machine, then their programs compile. The figures' surface
    (operator/shader.js with operator/garment.js) was ~55 s to compile alone on D3D, ~30 s now
    (cloth and skinSurf called once, the noise's corners a loop); surf()'s id chain still inlines
    fbm and vn in every branch: one noise evaluation for the branch's scales, chosen first, would
    cut it again. Their programs could be started before the sculpt is done (the material does
    not depend on it);
    **2026-11-24:** done, and the sculpt's wait found: the page's thread handed each part to a
    worker as the last came back, so the sculpt stood still whenever the page was busy building
    the scene; the bare body's two parts were only asked for after the soldier's nine were in and
    compiled. Now each worker has its own list (operator/rig.js sculptParts), the bare parts are
    sculpted beside the soldier's, and a stand-in of three triangles starts the figures' program
    at once (operatorStub). Measured (squadClash, the machine shared): the sculpt in at 29 s
    (a lab page alone: 6–8 s for all eleven parts), the figures ready at 57 s after they were asked
    for, where it was 2–2.5 minutes. What is left is the program itself (~55 s on D3D beside
    the scene's own; a second visit takes it from the browser's cache in a few seconds): the
    loading screen's 20 s cap (main.js SETTLE_FIGS_S) still lifts before it, so the stand-ins show
    for about half a minute. Not measured again in the docks or the intro;
  - the library's materials (render/pbr.js) are one program per variant (two-sided, instanced,
    vertex colours, transparent: 5–10 of them a scene, ~3 s each on D3D, the voxel surface ~7 s);
    merging the variants (one side flag a uniform) would need three's key changed;
  - the compiles share the browser's one compile pool: a stand-in's small program waits behind the
    large ones (18 s at worst, the mesh not drawn meanwhile); first the stand-ins, then the rest
    in the order they are needed, would show the scene sooner;
  - the intro's film look (render/cinePost.js) and the material bake (pbr.js bakePBR) still compile
    their programs when first drawn (the page waits a few seconds, behind the loading screen);
  - two or three 2–4 s waits are left in the scene's own pass, behind the loading screen: a material
    drawn before whose program changes later (needsUpdate, an instance colour added: the gate knows a
    material by its kind of draw, not by three's program key) and the RawShaderMaterials (never
    gated) compile when drawn; the world's build itself holds the page 5–14 s at the start (CPU);
  - measured (loaded machine, three agents): the loading screen goes after ~35 s (intro), ~40 s
    (greatForest), ~50 s (city), not yet the 20–30 s aimed at: most of it the programs compiling
    in the shared pool;
  - after the loading screen the quality steps down to the lowest on this machine (the frame time,
    the world's CPU step: not the compiles, which the governor leaves out).
- tankDuel at night (the magicians' conjured night, the moon under the horizon): the ground is
  exactly black once the sky has turned (it reads during the turn). Not the fog zones, the exposure
  or the AO (checked one by one); the night now has a floor of light (view.js NIGHT_SKY_K: the
  night sky's own light from high up, the hemisphere's night floor 0.42) but the ground stays 0:
  something multiplies it out at night (the environment map from the night sky?).
- The stand-ins (render/crowdFigures.js) have no arms that hold anything: a captain's papers float
  at the pose's point beside his stand-in until his full figure is drawn.

## In progress

- **The night's light** (branch night2; test/nightLight.test.js; shots in
  $TEMP/claude/night2-shots, the "before" in verify7-shots). Done:
  - beams of torches, weapon lights, flood lights and (new) cars' headlights drawn as light scattered
    in the air (render/lightBeams.js): seen in fog, mist on a damp night, rain, falling snow and the
    smoke each runs through; thin in clear air, gone by day; soft to the rim (|n·v|) and along its
    length; tiered (quality.js `beam`: 0 smooth, 1 smoke sampled along it and drifting motes, 2 more
    sides and a hot core). The spot each throws: the pools of real spot lights, and for the rest a
    soft disc on the face its beam meets (ground or wall: lamps.js beamFall now gives the face); the
    torches beyond the flashlight pool's 3 lights have such discs too (render/flashlights.js);
  - the night lit as the agents see it (render/nightLight.js from ai/perception.js skyLightOf: the
    moon by its phase and height, the stars, the cloud cover), the eye adapted to it (the exposure
    1.9..2.8 by how dark it is), a town's glow on the horizon and the clouds' undersides
    (world.city or world.cityGlow), the night's tone in the grade (render/post.js uNight: the dim
    parts grey-blue, the contrast eased); windowEntryNight is no longer an underground scene;
  - the frigates' stern lanterns lit by night, with a light each (render/frigate.js setLanterns);
  - the stars hidden by the clouds in front of each and by the haze and the fog;
  - surveilPost: the monitor wall on its cabinet's power; each screen its camera's picture as CCTV
    shows it (infrared grey by night, name and time), VIDEO LOSS for a dead camera, the recorder's
    channel list on a spare channel, black glass when the power is cut (sim/surveil.js
    screenState); the cameras' red lights out with the power; one planar mirror (256) on medium;
  - lightning: the bolts' strokes on a capped frame clock (render/view.js BOLT_STEP), so on slow
    frames the strokes and the flash are no longer skipped; the fog's colour lit with the sky's for
    the flash (N-storm2-lightning-held: a bolt injected and held on its first stroke lights the sea,
    the sails and the sky).
  Left over:
  - a beam has no soft edge where it meets a wall or the ground (that needs the depth: a soft
    particle test) and no shadow inside it (a window's frame does not cut it); the weather zones'
    local fog is not read by it (only the weather's fog and humidity); a signal flare's light is
    still soldierFx's own;
  - the exposure is worked out from the light model, not measured from the frame (no histogram
    auto-exposure); the intro's cinePost lens exposure comes on top of it;
  - the intro's own storm beat was not captured again (its load is over the 5 min the browser lock
    allows on the shared laptop): the night storm and its flash were checked in seaBattle at 23:36
    in a storm (N-storm-*, N-storm2-*); an unheld bolt injected 0.1 s before a shot was not caught
    lit at the frame rate there (it is lit for a frame or more of each stroke now: the test); the
    black band at the horizon under a flash is mended by the fog's colour but not seen again; the
    town's glow is on only where the world says it is a town;
  - the monitors give no light into the guard room; the convex mirror stays a polished env
    surface; the office's lamps are wall flood lights (their beams in the air, real spots for the
    nearest six).

- Left from water2, done in water3 (shots: water3-shots W3b-*, W3-k-*):
  - jumping the intro back to the dock: the view keeps a place left built, hidden (quality.js
    keepPlaces 2/1/1/1/0: WorldSurface stash/restore, its chunks' hashes checked and only the changed
    ones meshed again; PropsRenderer the same, its decal map off and on). Measured: the jump 6.4 s +
    13 s to the surface's being whole → 2.3 s + 0 s. The rest of view.setWorld (~1 s: the other
    renderers, the ocean) still runs; the trees, the crowds' figures and the frigates' drawings are
    not kept by place.
  - the kraken beat's bright blobs (W-kraken-41-after-jump) did not come back in three captures at
    41 s (tiers high and auto, its spray, its streams and its white water switched off one at a time:
    W3-k-*, W3b-k41-*): nothing in drawWater blows out now (the streams lit by the scene since water2).
    The white water it lays on the sea (and every spray's foam spot: ocean.js SPRAY_FOAM_GLSL) is now
    broken white water, not solid discs: a lobed, ragged edge, holes, thinner in the middle. If the
    blobs come back: the spray's forward scatter (render/waveSpray.js `rim`: up to ~2× the moon's
    light looking toward it) under the bloom is the next suspect.
  - the wreck beat's sea: normal at jump('wreck', 6) and after playing from kraken 60 s into it
    (W3b-wreck-6, W3b-play-into-wreck); the tier stepped down to the lowest on its own mid-film.

- Water4 (after verify7; shots: water4-shots, B-* / K*-* / P-* before and probes, A-* / A2-* after;
  tests: test/waterLook.test.js):
  - kraken 41's white blobs: not the HDR (read back before the bloom: nothing over 4, no NaN or Inf
    in the frames that showed them). The white arm-shaped columns 2-3 s after a jump to kraken 40-41
    (K4-c, K6-a; gone a second later: K6-nofire) were the background compile's stand-ins: the
    kraken's skin programs compiling after the jump, it was drawn plain and unlit in its material's
    white base × 0.6, white under the night's exposure × the film camera's ×2.46 and spread by the
    lens's bloom. Stand-ins are now dimmed by the light there is (view.js standInLight), a
    shader-coloured material's a dark grey, the kraken's skin its own red-brown (asyncCompile.js
    standColor, userData.standColor). Also: a lightning flash's capped light was capped by the tone
    mapping's exposure only, not the film camera's: now by both (render/lightningFlash.js
    flashExposure; a forced, held bolt over the kraken: A-kraken-41-bolt, -bolt2); the kraken
    blanching as a shot strikes it went to a near-white (0.74) skin: now a pale greyish flesh
    (render/kraken.js KRAKEN_PALE: A-kraken-41-d before it). A firefly guard sits before the
    bloom whatever the cause (render/post.js FIREFLY: NaN black by its bits, +Inf and anything over
    64 capped, a lone pixel over 4× its neighbours pulled down; quality.js firefly 2/2/2/1/1).
  - the sea battle's waterline: in a sea of Hs 1.7 m her wet band (0.4 m down) left the troughs a
    metre of dry, stepped bottom planking and the foam on none of it (P-sea-wetred): the band now
    1.6 m down to 0.9 m up, wet and foamed by where the sea is (render/frigate.js wetBandFoam). The
    sea's fine middle follows the camera in steps of a fine cell (render/ocean.js follow), so a ship
    far from the box is not on its 10-40 m outer cells.
  - the castle pond's jets land in a splash (render/castleCourt.js splashCover): churned, broken
    white at the foot, three rings running out and breaking up, flecks; no disc.
  - the dunes: the lattice of dark smudges was the sand scan's dimples repeating (hex tiling off on
    medium: D2-above vs D2-above-hex): sand and wet sand hex-tiled on medium and low too (quality.js
    hexGround; pbr.js hex 2), their scans flattened at the bake (pbrScans.js uFlat). The world's edge:
    the beach's own cross-section carried on past the box on its land sides (render/edgeGround.js
    shoreSkirt).
  - the submarine: her jumping wires drawn as lines too (a 3.6 cm rod broke into dashes), her
    flooding holes a lit dark recess, not black.
  - the jump back to the dock: the intro keeps its other place built whatever the tier (view.js
    keptPlaces / setKeepFloor, introPlayer.js INTRO_KEEP): on the lowest (keepPlaces 0, where the
    ladder sat on the loaded laptop) the dock's surface was meshed and 24 programs compiled again.
    The crews themselves reloaded in ~1.5 s (their assets cached): it was not the figures.
  - Left (water4):
    - the kraken after a jump to its beat is drawn for a few seconds as a flat, unlit red-brown
      stand-in while its skin's programs compile (A3-kraken-40-a, -41-a): no longer a white blob, but
      its programs should be compiled ahead (the beat before it, or the place's prebuild);
    - the frigate's waterline (A2-seaBattle-waterline, -bowfoam): the foam line is there but thin from
      off her side, and the lowest strakes' plank ends still make a stepped lower edge where a trough
      bares them: the hull's bottom planking (render/frigateHull.js) is boxes per strake, not a
      smooth skin; the ship does not heave with the waves (her pose's y is the still sea's);
    - the dunes: two straight dotted dark lines across the dry sand and dunes (A2-dunes-edge, A2-dunes-a:
      not found; candidates the path's footprints, a terrace edge's faces) and a light lip where the
      shore skirt meets the box's edge; the skirt is the edge's profile carried straight on (no dunes'
      own shapes out there). The sand is hex-tiled on low to medium now; the lowest keeps the lattice;
    - the submarine's flooding holes still read as rows of dark dashes from afar (they are her holes);
    - test/worldSurface.test.js "shaded again within a budget" and "a chunk meshed again" fail here
      (worldSurface.js untouched; a budget/timing test on the loaded machine), test/submarine.test.js
      "within a cost bound" and test/kraken.test.js "its step is cheap" fail on time under load.

- Grid solvers (heat, air, smoke, water) on the GPU with WebGPU compute, CPU path kept as fallback.
- Shared general physics: one rigid-body core for vehicles, debris, props and ragdolls.
- Room acoustics: echo and reverb from the size of a space and what is in it.

## Verification

- The tests that failed now and then are seeded (test/seed.js; TEST_SEED=n to try one over other
  seeds) and vehiclePerf measures this thread's CPU time. Over other seeds two still fail at times,
  for reasons of their own: the catacomb guards leave a door open one time in five (seed 2: no door
  closed in two minutes), and the dolphins' pod has one dolphin 16 m off one seed in eight (seed 7).
  Other tests that draw from Math.random unseeded may still flake.
- Look at the recent features in a real browser: poses, sounds, film cameras, sailing, driving,
  the gate, the smithy, the seated drivers and the crash, the riot, the river patrols, the reef
  (its GPU frame time was not measured), the dolphins and the whale, the colossus and the spray,
  the armour range, the crash's ragdoll, the furniture fire, the sea battle and its tactics, a
  shipyard repair, the seamen's and villagers' clothes, the intro movie's beats. Most are covered
  by node tests only.
- Left from the polish pass after verify4 (branch polish5):
  - the ships' white water (render/ocean.js setShipFoam) is the frigates' only (world.frigates: not
    the boats, the submarine, the carrier); their wet band is fixed to the hull (its foam line, since
    water2, at the waves' height from the open sea's Gerstner sum; since water3 at the drawn
    surface's, their sideways shift taken in: render/ocean.js oceanRise; still the open sea's waves,
    no shoaling, no hull's lee);
  - the abandon-ship launch: the men sit and row in step, but their hands are not on the oars (the
    boatRow clip as it is) and they do not roll and pitch with the boat;
  - a torpedo's track is patches of white water riding the waves (render/submarine.js Track, on
    the open sea's drawn surface since water3), not foam in the sea's own shader;
  - the sea colossus's figure is a smooth mesh over its hidden voxels: soot, heat and spalling on it
    no longer show (its voxels still take them);
  - the moving city car's wheels (the traffic's family body) neither spin nor steer;
  - the road edges' bands are the city's carriageways only (not the pavement's edge to the lawn,
    nor the Fantasy world's dirt roads);
  - jumping back in the intro after the wreck beat: the ship's battering (masts lost) is not mended;
  - test/animalsHerds.test.js "each kind spawns…": the fox does not move in its 40 s (fails on the
    base too).
- Automated screenshot comparisons and frame-time budgets per scene.
- A profiler view in the app (time per solver per step).

## Scale and rendering

- Larger worlds streamed in seamlessly (levels of detail, occlusion culling) instead of separate
  places built on arrival.
- Global illumination, better shadows, temporal anti-aliasing, reflections.
- Volumetric smoke, steam and fog instead of particles.
- Authored physically based art: the world has procedural PBR materials over smooth surfaces
  (render/pbr.js, render/worldSurface.js, PLAN3 AU); scanned textures and authored models are not
  in yet (see *AV* above).

## Animation

- Motion-captured clips and smooth blending between motions.
- Full-body inverse kinematics: feet on uneven ground, hands on grips and oars (a driver's hands
  on the steering wheel are done: operator/rig.js `wheelHands`; the frigate's crew's hands and feet
  on ropes, bars, rungs and footropes too: `setIKPose`).
- Facial animation. (Ragdolls are done: the dead, the thrown, a climber's fall; physics/ragdoll.js.)

## Audio

- Recorded samples next to the synthesised sounds (there is no sample loader yet; the sea's voices,
  the chanty, the fiddle and the intro's ambience are synthesised: audio/seaVoices.js).
- Sound muffled through walls and doors (occlusion), mixing groups, a better 3D positioning model.

## AI and tools

- A general navigation mesh for walkers and vehicles.
- A behaviour-tree editor and a debug view of AI decisions.
- Asset browser, visual scripting. (Undo: the editor's and the Terrain mode's, whole-scene, 60
  steps; the Story and the Rig's panels have none of their own.)

## Game layer

- Saved games, what is left (PLAN3 phase BU): only the place you are in is saved (the other places
  of a world you went through are built again as they started); a function an agent holds that
  captures something (a "then" when he gets there, other than the squad's named ones) is lost (he
  arrives and does nothing more); a jet you fly is not boarded again (you stand by it); a save is the
  whole world's fields, gzipped (~1 MB for a small scene, more for a large one; written on the main
  thread). The walk's on-screen state (the mask's cracks, messages) is not saved. In the browser
  (headless, the machine at 100 % CPU) the snapshot took 0.3 s and its gzip 0.8 s (squadRange, 13 MB
  raw, 0.5 MB saved), but IndexedDB was slow: a first read 33 s, a write 3 s (the slots' list is now
  copied to localStorage); a load was not timed to its end and the Saves / Access tabs, the loading
  screen and the profiler were not seen. Look at them in a browser on an idle machine.
- Gamepad: no vibration; the frigate's helm and the train's cab read keys only (not analogue).
- Localisation: English and Dutch for the game menu, saves, loading, subtitles and the profiler;
  the editor's panels, the HUD's messages and the agents' lines are English only.
- Subtitles show the radio, shouts and your replies; a talk's own lines are in the dialogue box.
  The colour-blind palettes recolour the interface, not the world (the soldiers' sides, the heat
  view).
- Multiplayer.

## Platforms

- Mobile tuning; consoles are out of reach for a browser app.

## Vehicles on the shared physics engine: what is left

- Boats and the helicopter are still carried by their own models (velocity tracking); the
  HullBuoyancy / RotorForce force generators are unused by them. Jets (walk/flight.js) are not
  bodies in the shared world.
- People are bodies only for the cars (near a moving car, this frame); a helicopter or a boat
  does not meet them.
- A helicopter's step costs ~1.5–2× its old model's (~0.2 ms more per simulated second: the
  carried body's bookkeeping; the old model is tiny); cars and boats are at or under 1.3×.

## Known limits of features already built

- The submarine (src/sub/): not yet seen in the browser (the GPU headless captures timed out on the
  loaded machine; her drawing runs in node: ~132 000 triangles inside and out, no errors): the
  shots surfaced, diving, under the sea, a torpedo run and hit and her decks are still to take. A frigate's guns do not fire at her surfaced, and the frigates' lookouts
  see her only once she has torpedoed one of them (then they run: `world.seaMonsters`); no depth
  charges, no deck gun firing, no snorkel, no decoys. Her crew are the instanced low-poly figures
  (no full figures, no hauling pose at a reload); men are not left on deck when she crash dives
  (you are, if you stand there: swim). Her hull's damage is not drawn (no holes, no dents) and a
  flooded compartment is not drawn as water inside her. The torpedoes' trails and her bubbles are
  the drawing's own particles (not the spray's); the explosion's column is drawn twice over (the
  spray's and the blast's own). The ocean is hidden whole while the camera is inside her dry spaces
  (up an open hatch you see the sky, no sea). Under the sea the murk is the scene's fog (no god
  rays, no caustics on her hull from below). Not placed in the Fantasy world's bay (an 18th-century
  world: a WW2 boat would not fit there); only `?scenario=submarine`. The walk-through is stopped
  at the place's edge: aboard her you walk only while she is within the place's 100 m.

- X-ray / echo vision draws the anatomy's simple pose per stance (standing, crouched, lying): the
  arms hang at the sides even when the figure holds its rifle up. Drive it from the figure's
  animated bones instead.

- Cars: no gearbox creep at idle; collisions treat the body as a box; hitting the player gives a
  fixed hit; enemies lose sight of you while you drive or row.
- Ruts are flat marks (except in snow) and are not saved with the scene; ice never breaks under a car.
- Boats cannot run up a beach; the wake does not move the water surface.
- Film cameras: one track only; a dissolve needs touching clips; framing ignores roll.
- The gate: sentries walk straight to the barrier; no driver gets out to open an unmanned gate;
  ordinary doors are not managed gates.
- Intel board (ai/intel.js): the command post's monitor wall (render-to-texture from each headcam) is not built; a drone sees what is under it in the open (40 m round its point; no line-of-sight test from its height).
- Furniture as bodies (sim/furniture.js, PLAN2 K): water from a hose, an extinguisher or a
  sprinkler does not wet a part (a burning piece goes out only for want of oxygen); a plastic part
  does not melt; the AI walks through furniture (a man walking calmly only brushes what stands on the
  floor), it does not path round it; a piece's fire reads the air at up to three points a part (a
  long sofa's base burns as three); after a blast ~60 awake bodies cost the rigid world 10–40 ms a
  step for a few seconds; a city resident takes the nearest free seat or bed within ~3 m of the spot
  his room gives him (it may be in the next room through a wall).
- Furniture fire (sim/furniture.js, PLAN3 AR): in the furnished house's big open living room no
  hot layer forms (~65 °C under the ceiling with the sofa at ~1.4 MW: the air model mixes the room
  top to bottom), so the spread there is by the flames' radiation alone and there is no flashover;
  in a closed room the layer does form (~600 °C).
- The armour range (sim/tankGun.js, PLAN3 AP): HE breaks at most five voxels a round; a structure's
  load paths are its voxels' (no reinforcing steel: a slab does not hang off its rebar); a tank crew
  has no infantry tactics of its own (it does not reverse into cover or keep a hull-down position);
  the commander in his hatch is drawn as the sculpted figure only (the stand-ins stand in full).
- Fire support (ai/fireSupport.js): the air strikes are rockets put on the mark (the helicopter's from
  where it is; the jet's from an off-map run, a flight of the side ordered to engage as well); a
  helicopter is not flown on the run itself; no artillery; "cornered" is from walls round the enemy
  or a team on its other side, not from the ground's escape routes.
- Wire cutters (ai/wireCut.js): the cut is drawn by the work clip only (no cutters in his hand).
- Gas thrown back: you pick it up and throw it at once (no held canister, no burn of your hand
  beyond a little health).
- Magic (ai/magic.js, ai/weatherMagic.js, ai/magicAI.js): a man held by telekinesis is drawn standing (no struggling clip); the
  magician does not teach his spells to you (yours are your skill tree's).
