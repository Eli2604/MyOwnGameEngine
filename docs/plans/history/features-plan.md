# The features plan: what you can do

Written 2026-12-11 (branch `todoPlans`, PLAN3 FX) when [docs/TODO.md](TODO.md) was split into three plans. This one
holds **what you can do** in the engine: the open requests, the MCP assistant's and the editor's gaps, the library
files, the showcases, the behaviour still missing from what is built, and the known bugs. The look is in the
[AAA plan](AAA-plan.md); how the engine runs (performance, streaming, solvers, the renderer path, saves, the tests) in the
[engine plan](engine-plan.md). What is done is recorded under its phase in [PLAN3](../PLAN3.md), not here.

**How an item reads.** `FEAT-n` is its stable ID (kept when items move or are done); "(was TODO 51)" is its number in
the old list (the list before the split is in git at 9f1b188c, docs/TODO.md). Then: its **status** (open, in progress,
done — with its PLAN3 phase), its **priority** (P0 critical, first to fix; P1 next, P2 soon, P3 later) and its **size** (S a day's agent run, M two
to three, L a week or more). **The priorities are first guesses** from the old list's wording and order, for the user to
adjust. When an item is done: mark it done with its phase, then drop it at the next tidy-up (PLAN3 keeps the record).

Counts: 137 items — 25 done, 16 in progress, 93 open, 3 partly done; P0 8 done + 13 in progress (none open); P1 12 done + 0 in progress + 4 open; P2 1 done + 2 in progress + 29 open + 1 partly; P3 4 done + 1 in progress + 60 open + 1 partly. (Recomputed 2026-12-22: FEAT-211 and FEAT-213 in progress, FEAT-212 open; FEAT-165 done, FEAT-169 in progress; 2026-12-23: FEAT-207 done (WP-J), FEAT-169 done (WP-A), FEAT-204 done (WP-D).)

## Critical: first to fix (P0)

Requested 2026-12-12 by the user as **critical, the first to fix**, before any P1. The aim behind them: every rigged
thing (a soldier, a dog, a camel, the dragon, the phoenix, a bat, a car, a tank, a jet, a boat, a ship, the kraken, a
palm) is worked on the same way, in the same panes, from an object to a rigged item to a group. **The acceptance test
(FEAT-181):** the palm tree, the tank and the ship from the movie taken through the editor from an object to a rigged
item and into a group.

- **FEAT-170** · done ([GP](../PLAN3.md#phase-gp--the-rig-workbench-made-real-hit-zones-hit-it-view-physics-rigdamage): the dragon's, phoenix's, helicopter's, a vehicle's and the parts' own controls moved into the workbench's sections and put back when another kind comes; 2026-12-22 (GP, "One Rig UI"): the workbench docked in the Rig's properties for every kind, open all the time, its tabs the Rig's only ones (the stage's old tabs gone from the bar); a person's Clips under Animations, his hit zones under Hit zones, his Agent, Looks, Body, Skills and Gear & loadout as "its own" sections after the shared ones (a dog's or an animal's without Body; no other kind has any); a section opened by the stage itself opens in the workbench; the soldier, the dragon, a car and the dog Rex checked side by side in the browser; 2026-12-23 (WP-F): every rig of every rig file a workbench item (public/examples/rigs/index.json items, 63 rigs of 46 files; each rig once in the Rig's Object list and the Open dialog's cards: the Rig's own kinds and its stand-in picks carry their rig, every other rig in the group of what it is (places & routines, vehicles, weapons, doors & gates, machines & props, creatures …), every pick opened one way, rig/rigItems.js rigObjectList, rigPickTarget), the volcano, the feast, the naval launcher, the catapult, the smithy, the cenote and the climbing gym among them, each with the same sections; one with no figure of its own on a stand-in of its own (its 📦 object drawn from its file, or a marker); test/rigWorkbenchItems.test.js holds every rig file to an item) · P0 · L — **One Rig UI for every kind**. Today a soldier, the dragon and a vehicle each have
  their own panes and controls for no reason (compare them side by side). Every rig item gets the same sections, in
  the same order and with the same controls: Animations (FEAT-171), Hit zones (FEAT-172), View (FEAT-173), Hit it
  (FEAT-174), Skeleton and IK (FEAT-175), Physics and environment (FEAT-179). A section only says that something does
  not apply to a kind; it never looks different for one.
- **FEAT-171** · done ([GR](../PLAN3.md#phase-gr--the-rigs-as-files-rigfiles): the workbench's Animations section, the same for every kind: the item's animations listed, added, changed, removed; each played with a transport — play, stop, scrub, speed, loop — run by the stage; the item's rig file loaded and saved there; its acts from the file, the dragon's among them, played on the stage; 2026-12-22 ([GP](../PLAN3.md#phase-gp--the-rig-workbench-made-real-hit-zones-hit-it-view-physics-rigdamage), "One Rig UI"): 🎥 Record from motion capture there — a video or GIF of a person, MediaPipe, retargeted, his clip made and put in the item's animations — for a person's skeleton, the others saying why; 🦴 Keys & IK there: the dragon's, the phoenix's, a dog's or an animal's bones on a timeline with IK on its feet, head, tail and wings (rig/beastClipPanel.js), its saved clips listed and opened, a person's clip editor; left: a vehicle's joints keyed on a timeline (Skeleton & IK sets them, its acts are its clips)) · P0 · M — **The animation pane, the same for all**: the list of the item's animations; create
  a new one, record one from motion capture (FEAT-3), update one (keys, IK, timeline), remove one; the transport
  (play, scrub, speed, loop) at the bottom. The dragon has no pane to set frames today; it gets this one.
- **FEAT-172** · done ([GP](../PLAN3.md#phase-gp--the-rig-workbench-made-real-hit-zones-hit-it-view-physics-rigdamage): the zones saved on the item's rig (its rig file, `hitZones`) and its 📦 library entry; the tables (sim/wounds.js ZONES, models/creatureZones.js, models/vehicleZones.js, the dragon's and phoenix's) are the defaults they are seeded from, src/sim/zoneTables.js; the simulation applies them, src/sim/itemZones.js. Left: a zone the user adds on the dragon, the phoenix or a vehicle is hit on the Rig but not yet in a scene's own ray tests) · P0 · L — **Hit zones made by the user**: on any item, create, name, move, resize and remove
  zones, each linked to the object (to its bones or its parts, so they follow it). Per zone its damage criteria: the
  multiplier, its hit points, and what it does, with amounts: bleeding (how much), leaking oil or fuel, catching
  fire, breaking a part off, slowing it, killing it. Saved with the item and used by the simulation (in place of the
  fixed tables: operator/rig.js ZONES, models/creatureZones.js, models/vehicleZones.js, the dragon's and phoenix's).
- **FEAT-173** · done ([GP](../PLAN3.md#phase-gp--the-rig-workbench-made-real-hit-zones-hit-it-view-physics-rigdamage): src/rig/rigBench.js draws the skeleton, the zones, the IK ends and the physics boxes over any kind, the object hidden or shown) · P0 · S — **A View button**: show the object, or only its skeleton, and/or its hit zones (and
  its IK handles, its physics parts), in any combination; the same for every kind.
- **FEAT-174** · done ([GP](../PLAN3.md#phase-gp--the-rig-workbench-made-real-hit-zones-hit-it-view-physics-rigdamage): a force (bullet, arrow, shell, blast, push…), a click on the item or a zone's Hit, its effect played (blood, oil or fuel, smoke, fire, a part broken off, a stagger, death), the readout and Reset to whole) · P0 · M — **Hit it to see what happens**: for every kind, click it (choose the weapon or the
  force) and the zone's damage plays: blood, oil, a fire, a part broken off, it staggers or dies, the readout of
  what was hit and its state. Reset to whole.
- **FEAT-175** · done (2026-12-23 follow-up, WP-C: one frame for every skeleton — each bone's pivot in its parent's frame, as joints and three.js bones are; the `frame` field dropped; rig files version 2, an old file's object-frame skeleton converted when read (rig/rigFiles.js upgradeRigFile); the bat's and the palm's converted by scripts/skeletonFrames.mjs, which checks no bone moves; objects/rigPrep.js writes the parent frame, its joints too. Weights painted: src/rig/skinWeights.js, rig/weightPaint.js, the Weights block in Skeleton & IK, saved as the rig file's `weights`; the bat rigged — bat.rig.json, 11 bones, wing IK, 5 clips, its weights —: [GR](../PLAN3.md#phase-gr--the-rigs-as-files-rigfiles). Before: [GR](../PLAN3.md#phase-gr--the-rigs-as-files-rigfiles): Skeleton & IK in the workbench edits any item's skeleton, rig/rigSkeleton.js: bones added, renamed, parented, deleted, their pivot, axis, hinge or slide and limits set, IK chains to a bone made and removed; seeded from the rig file's joints or the 📦 entry's pivots, saved on the rig and into its file as its joints.) · P0 · L — **Make or adapt a skeleton, define its IK, then its animations**, for any object:
  add, move and delete bones, parent them, name them, paint or fix the weights, define IK chains and their targets
  and limits. For example the bat has no skeleton today and its wings should be moved; vehicles made of parts
  (FEAT-176). Builds on rig/beastClips.js `ikHandles` and FEAT-165 (the motion map).
- **FEAT-176** · done (the car's wheels, boats.rig.json's motor boat and row boat, the frigate's wheel, capstan, rudder, yards, boom, gaff and guns are their files' joints: GR; left: the canoe's paddle in code. Before: [GR](../PLAN3.md#phase-gr--the-rigs-as-files-rigfiles): the pivots are the rig files' joints — the SUV's doors, bonnet and tailgate, the tank's turret, gun and recoil, the rocket truck's turntable and cradle, the bikes' steering, wheels and cranks, the terminal's cranes and carriers —, each driven by a value of the simulation's state, physics or AI (rigFiles.js jointsPose), editable in Skeleton & IK and saved with the file. The jet's canopy and flaps, the rocket truck's and the tank's pivots, the helicopter's rotors, blades and sliding doors are their files' since GX) · P0 · M — **Vehicles of parts get a skeleton with IK**: the wheels turn and steer, a turret
  traverses and its gun elevates, a rudder, the tracks; driven by its own clips and by physics so it actually moves.
  The car, the jeep, the tank, the jet, the helicopter, the boats and the frigates (whose pivots, PLAN3 kraken/ship
  rigs, are written by code today: make them editable).
- **FEAT-177** · in progress (2026-12-22, inventory (PLAN3 HN "Inventory of what is still made in code"): `codeObjects --check` 0 match the code, 782 files: every object the Objects list shows is a file, every rig the Rig list shows a rig file; still drawn in code there: the stages' drawing aids only (2026-12-23, WP-E: the Rig's motor launch a file, ships/boats/motor-launch, named by boats.rig.json motorBoat; the swarms' shapes a figure file, creatures/animals/swarms; the drone camp's bastions and tents files, props/military/*: [code-to-files](code-to-files.md) "Inventory … 2026-12-23"); the world's own builders (78 of 173 src/models lay prims, 160 of 247 src/render make geometry) are FEAT-200's. 2026-12-16: 175 example objects written as files to public/library/objects/<id>/ WP-O (2026-12-23): no code lists the objects: objects/examples.js reads the library's index.json, each entry.json its notes (248 moved in); objects/kit/index.js, objects/codeObjects.js, FILE_OBJECT_RECIPES and SCAN_OBJECT_EXAMPLES deleted ([objects-editor](../../engine/editor/objects-editor.md#the-files-are-the-source))
  by `node scripts/codeObjects.mjs`, `--check` passes; 45 added by src/objects/bakedObjects.js, which bakes the
  world's own builders as they are built: the other 15 animal species and the 5 dog breeds (rigged four-legged),
  the dolphin, the humpback (pectorals on pivots), the detailed helicopter (rotors on pivots) and jet, a train car,
  the shaped sedan, SUV, van and truck (wheels on pivots), the detailed rowing boat, the shipyard's launch and
  sheer legs, two village houses and 11 village props; the tank, helicopter, jet, boats, catapult, dragon, phoenix,
  the hoofed animals and birds, buildings and props were already in src/objects/codeObjects.js. Second pass: 269
  in all, 94 added by src/objects/bakedModels.js (a model's prims via objects/primsObject.js: exact shapes, or the
  world's voxels meshed where it carves; or the model placed in a small World and drawn by its own renderer):
  all 25 tree kinds (trunk, branches, foliage clumps), two hedges, log, stump, boulder, a climbing boulder's face,
  mushrooms, grass tufts, a flower bed sample, two spider webs; alarm (siren, bell), burner, candle, tea cup, metal
  bar, gas cylinder, spike strip, two range targets, gun rest, training dummy, flood light (pole, wall), film
  camera (its figure out of editor/cinemaPanel.js into cinema/cameraGizmo.js; pan pivot), two security cameras,
  side table, clothesline, curtains, garden fountain, window, two wall segments, wood pile, loose drum and crate,
  wind turbine (nacelle and rotor pivots), solar row; motorcycle and bicycle (steering, wheels, cranks on pivots),
  rocket truck (turntable, cradle, wheels), submarine (planes, rudder, screws, hatches), spaceship, quadcopter
  drone (four rotors); garage (door pivot), tiled shed, greenhouse, veranda, deck, mill (wheel pivot), smithy,
  temple, church, office block, three city buildings; the frigate's 18-pounder (barrel pivot), bower anchor and
  capstan (pivot); the drone camp's desk, jammer and mast; 20 and 40 ft containers, the STS crane (boom pivot),
  the straddle carrier. Third pass (2026-12-16): 285 in all. The examples name their .glb in the project library
  instead of carrying it (public/examples/objects 61.0 MB → 6.0 MB; editor/libraryFiles.js referenceFiles,
  resolveItemFiles), and the project library is loaded lazily (ENG-127: the editor up in 8 s instead of 40 s on a
  fresh profile). 16 added: 10 CC0 Poly Haven scans vendored at 1k into public/library/objects/scan-*
  (scripts/vendorScans.mjs, src/objects/scanObjects.js; 0.6–4.0 MB each: wooden chair, brass vase, painted bench,
  barrel, jerrycan, wooden table, gothic statue, and the 9.5 MB candelabra set split into candelabrum,
  three-candle holder and candlestick), which the world now also reads from the repo before polyhaven.com
  (render/assets.js); the giant spider (its rest pose baked through its own renderer, 32 leg segments and 2 palps
  chained on pivots, 4.2 MB); a gorilla, a chimpanzee and a macaque, capuchin and langur (baked from the sculpt,
  coat colours in the mesh; neck, arm, leg and tail chains on pivots, 1.0–1.5 MB). The straddle carrier's hoist
  is a slide joint (objects/rigFit.js joint 'slide', render/riggedObject.js; the spreader and container go up and
  down, the ropes with them; it has no wheels, only bogie boxes). 98 MB in public/library/objects. public/examples/
  reorganized: the 114 example projects and their index in scenes/ (moved with their history), beside agents/,
  groups/, objects/, rigs/, stories/ and a README.md saying what each holds (?project= and ?scene= open them as
  before; an old address or a copy at the old place is still read: editor/project.js exampleUrls, movedExampleUrl;
  editor-and-tools.md, the examples' folder). Left in code:
  the apes' and monkeys' fur (the world draws it as instanced shells in its own shader, render/apes.js; a .glb
  does not carry it and 📦 Objects has no groom for library objects), the human base figure (operator/rig.js needs
  the Rig's sculpt assets loaded in the browser: not built in node; the Rig already exports the man as .glb,
  operator/figureGlb.js) and the scene-sized places (castle, great hall…: voxel scenes, not objects)) · P0 · M — **Every object an example file, not code**:
  check the codebase for every object still made only in code and list each as an example in 📦 Objects and the
  Rig, written to files that open and edit like any object.
- **FEAT-178** · done ((a): the dragon, phoenix, helicopter and jets let the view out to 400–600 m and the dragon has Follow; 2026-12-22 ([GP](../PLAN3.md#phase-gp--the-rig-workbench-made-real-hit-zones-hit-it-view-physics-rigdamage)): for every kind, the orbit's limit by its size and how far it went (at least 300 m), the far plane (was 250 m) and the fog (was 22–80 m) kept beyond it as the camera pulls back, and View › Follow (rig/stage.js viewFit); WP-B 2026-12-23: a flyer the environment blows, pushes or tows off is followed by the stage's camera, Follow on or not, till it is still again (rig/flyerEnv.js chaseFlyer); Reset or a revive brings it home (its drift undone, sim/flightEnv.js bringHome, jumpedHome) and the camera back with it; and the stage-edge drift limit (dragon 40 m, phoenix 20 m, helicopter 120 m) is gone; (b) [GR](../PLAN3.md#phase-gr--the-rigs-as-files-rigfiles): opening an example (File › Open…) just opens it: one of its name already in the library is opened as it is, not asked about or renamed; checked again in the browser 2026-12-22: Rex, the alley cat and the jeep (agents) and the dog objects opened at once, twice over, no dialog) · P0 · S — **Bugs in the Rig's navigation**: (a) zoom out is too limited: the dragon flying
  leaves the view and cannot be followed (the orbit's max distance by the item's size and its motion; a follow
  camera); (b) opening the dog (File › Open…) does not open it but asks to import and rename it: opening an example
  must just open it.
- **FEAT-179** · done ([GP](../PLAN3.md#phase-gp--the-rig-workbench-made-real-hit-zones-hit-it-view-physics-rigdamage): land, sea or air, gravity, buoyancy (a box hull of its size and mass through sim/buoyancy.js; the motor boat floats by its own hull now, as the row boat did), wind and weather (sim/wind.js gusts), a push, push down and a tow, with a readout; the dragon, the phoenix and the helicopter moved by it too, in their own simulations (sim/flightEnv.js, rig/flyerEnv.js): their lift from their rig files' wingbeat or rotor clip (FEAT-201) against the gravity and the air set (more than their wings give and they sink to the ground; in space no lift, no wind, a push kept), the wind and its gusts against what their flight holds (a storm blows them off their line, as far as it takes them), a push, a hit, a tow, their feet's or skids' friction on the ground; the readout says how it flies, View › Forces draws the lift; their world behaviour untouched. WP-B 2026-12-23: in the air a flyer ignores the environment's buoyancy (its lift is its flight model's: a buoyancy of 0 does not drop it; sim/flightEnv.js flightAir); one source of mass, the rig file's flight mass (the dragon 3000 kg × k³, the helicopter its own load) for hits, weight and wind, the stage's per-kind table without the flyers; the stage's camera follows a flyer blown off, no stage edge (FEAT-178)) · P0 · L — **Physics and environment on every rig, the user's to set**: the boats' animations
  look fixed, but a boat should float by physics. For every rig: where it is (on land, on the sea, in the air),
  gravity, buoyancy, wind and the weather, custom forces (a hit, a push, a tow), each adjustable, so its animation is
  seen under them (the Rig's weather panel, sim/buoyancy.js, sim/wind.js).
- **FEAT-180** · done ([GS](../PLAN3.md#phase-gs--p0-objects-parts-and-species-p0objects): each species and coat a groom preset in a file, public/examples/grooms/species.groom.json — its coat at the regions' root and tip, its markings as pattern and colour —; used, brushed and saved as the species' preset in Groom; a kept preset drawn on all its animals by the renderer; the world's default stays the coat shaders until one is kept) · P0 · M — **Animal species as presets of the real groom**: each species a preset of the
  groom (its coat and its markings as parts, editable in Groom), or a rigged object example, instead of a fixed
  look in code (FEAT-167 reads a coat from a photo; this is the species' own).
- **FEAT-181** · done ([GS](../PLAN3.md#phase-gs--p0-objects-parts-and-species-p0objects): the parts separated (a piece into its connected parts; a merged plant by its shape), each said what it is for its rig, a rig prepared from them — skeleton, IK, cloth pinned, lines tied, a ship's shrouds and stays — saved as a rig file in GR's format and made a group of the new kind Rigged objects; the palm, the tank and the frigate taken through the editor in node and in Chrome. Extrude and subdivide were there: Edit's extrude, Model's Subdivide mesh) · P0 · L — **Split a model into parts, to prepare it for rigging**: extrude, subdivide and
  separate a model's parts, and say what each part is: (a) a boat: the sails as cloth, the cords as lines, the
  cannons as parts on pivots; (b) a tree: the trunk, the leaves, the fruit; (c) a pirate: his clothing, garments and
  other gear; (d) a car: the wheels, the chassis. **The test:** import or use the palm tree (photo → TRELLIS, in the
  project library), the tank and the ship from the movie, and take each through the editor from an object to a
  rigged item to a group.

- **FEAT-197** · in progress (PLAN3 GT, `wetTraces`) · P0 · L — **Skin and cloth that get wet, muddy, stained and sandy, and keep the traces**.
  Today sim/bodyWeather.js steps wet, mud, snow and sweat per body region (about 20 regions, one value each) and
  operator/bodyWeatherFig.js puts them on the skin, hair and clothes as masks: a region is wet or muddy as a whole,
  and a fluid leaves nothing of its own. Wanted, on skin and on cloth alike: (a) **wet** where the water touched
  (the water line, a splash, rain on the side facing it, a soaked sleeve), cloth darker, heavier and clinging
  (the cloth simulation's mass and stiffness by its wetness), drying from the edges; (b) **mud** where it was
  picked up (feet, knees, hands, a fall's side), caked when it dries, flaking off; (c) **fluid traces**: blood,
  oil, fuel, wine, paint, water leave a stain where they hit or ran (a splash's spatter, a drip's run down by
  gravity), soaking into cloth and spreading along its weave, drying to its own colour and staying until washed;
  (d) **sand sticks**: on wet skin and cloth, and on mud, grains drawn where it stuck, falling off as it dries or
  is brushed off. Painted in each surface's own texture space (a small per-figure, per-garment map, written where
  the contact is), not per region; read by the skin, cloth and hair shaders; the same for animals' fur and for
  objects' cloth (sails, tents, flags). Washing: water, rain, wading. **This is detail, by the LOD**: most of it
  matters only up close, so it is simulated and drawn only there. Close up (the camera's near figures, a
  close-up, the Rig): the maps, the stains' runs and spread, the sand's grains, wet cloth's weight. At middle
  distance: the per-region masks only, stains as a region's tint, no grains, no cloth weight. Far: nothing new
  stepped or drawn. A figure coming close starts from its regions' values; its maps are freed when it goes.
  Cost: measured per figure; the maps' size and the near distance by the quality setting.
  **A Splat tool in the Objects editor** (beside the force test, FEAT-174's Hit it): pick what (water, mud,
  sand, blood, oil, fuel, wine, paint, rain, a puddle stepped in), how much and how fast, then click or drag on
  the object, a figure or a garment to throw it there; watch it soak, run, spread, stick, dry and wash off, with
  time sped up or paused, a readout (how wet, what stain where) and Reset to clean. Works on any object with skin,
  cloth, fur or a material that takes it; also an assistant tool (splat).
  **Hair (and fur, feathers) too**: today the hair groom reads one wet value for the whole head (operator/hairGroom.js:
  shorter, clumped, hanging straighter, darker and glossier). Wanted: wet where the rain or the splash reached it (the
  top and the wind's side first; a fringe, a beard, the ends that dipped in water), the strands clumping into wet
  locks there, heavier and swinging less in the wind and on a turn of the head, dripping from the ends, drying from
  the roots and frizzing up as it dries; mud and blood matting locks together, sand caught in it, snow lying on top.
  By the LOD as above: strands and locks up close, the one value for the head beyond. The Splat tool and rain on the
  Rig work on a groom as on cloth.
  **The acceptance case (the user's, 2026-12-16): a man wearing glasses gets a glass of wine thrown in the face.**
  His hair wet at the fringe and front, clumped, darker and glossy; the wine dripping from the glasses, some of it
  staying on the lenses and frames as droplets and a film (glass and metal are hard and non-porous: it beads and
  runs, nothing soaks in); his face wet, with red runs down the chin and neck; his clothes going red where it lands
  and runs (the collar, the shirt front), soaking into the weave, spreading, drying darker. Checked by a node test
  (test/wineInFace.test.js: the hair, skin, glasses and shirt maps and the drips), an example scene that replays the
  throw (public/examples/scenes/wineInFace; the same throw is the Splat tool's `wineInFace` preset) and a browser
  check with close-ups before, just after and some seconds later.
  **Done in GT** (PLAN3): the trace maps (sim/traceMap.js: skin, cloth, hair and a hard layer for glasses; splat,
  throw, run, soak, spread, drip, dry, wash, rain, wading, mud and sand that stick), on the skin, painted clothes,
  garments (their colour, cling and weight) and hair (wet locks, drying from the roots), by the LOD and the quality;
  the middle distance's stain tint; clear glasses as face gear; the Splat tool in the Rig workbench beside Hit it and
  the `splat` assistant tool; the wine case. Second pass: streaks from where it hit, soft edges, maps 128 a side at
  high, drips that land and are coloured, hair and beard taking the wine, mud and sand that show on dark cloth.
  Third pass: objects' cloth (sim/surfaceTrace.js on a hanging cloth's grid or a mesh's uv: sails, tents, awnings,
  flags, banners, the wash; rain and snow on the side facing them, runs the way it hangs now, heavier where wet; by
  the LOD: render/surfaceTraceFx.js), the Splat tool on the Objects editor's library objects (Physics › Splat it:
  objects/splatTool.js, a stand-in shows it), snow lying on hair (and on the maps: melting, sliding off), the hair
  frizzing as it dries, splashes onto a figure's map, his coverage rebuilt when a garment comes after his map, mud
  flaking in patches.
  **Left**: animals' fur and feathers' own maps (their coats take one wet and snow value), the assistant's `splat` on
  a library object, snow drawn on skin and clothes from the map (the masks show it), a browser check of the third pass.

- **FEAT-198** · in progress ([GU](../PLAN3.md#phase-gu--worn-gear-as-the-librarys-objects-worngear): (a) the human's attach points in
  public/examples/rigs/human.rig.json, edited in Skeleton & IK and saved with the file; (b) kit items naming library
  objects at points (the hat, cap, nasal helm, glasses, watch, rings, necklace, earrings), placed on his bones, fitted
  to his body and sculpted head, merged and skinned one mesh per material, shared by figures alike, the ladder and
  kitCover kept; (c) clear, sun and reading glasses, a watch, rings, a necklace, earrings as objects and kit choices,
  the soldier's sunglasses an object, not his sculpt; (d) any object worn at a point, dropped onto a man in the Rig;
  (e) weight and head protection from the object's parts; (f) the shields, the armour layers (gambeson, mail and its
  coif, lamellar, breastplate, plate arms and legs: fitted pieces, each named by its bone), the great helm, the gas
  mask, the belt, harness and chalk bag worn as library objects, one copy, drawn as before (their bounds against the
  old code's: test/kitWornObjects.test.js); weapons, tools and pouches were files already; (g) WP-D (2026-12-23): the
  cloak, mantle, surcoat, tabard and hood library garments (their patterns' drapes on the bind pose, baked by
  scripts/bakeWornGear.mjs) worn through FEAT-204's garment fit over his armour in his kit's colour, their loose cloth
  live close up (test/kitWornGarments.test.js: within 1 mm of the code's drape; over a breastplate each its own
  garment draped over the plate, kit/garments/*-over-plate; over softer layers within 2.5 cm); the military helmet and the pack
  library objects holding his sculpt at its four spacings, drawn by his own shader (operator/wornGear.js;
  test/wornGearFiles.test.js: the sculpt's triangles at each spacing). Left: the balaclava and
  masks, three footwear kinds, the scabbard, crutch, banner cloth and crossbow string; the looks' jewellery apart) · P0 · L — **What a figure wears is the library's objects, one copy**. Today the kit (ai/agentKit.js:
  weapons, shields, armour layers, cloaks, headgear, face gear, footwear, tools, accessories) is drawn by
  operator/kitGear.js from primitives in code, while the same things are library objects (kit/headgear/hat, -boots,
  -gloves, -gas-mask, -belt, -pouch, -shirt, -trousers, -cloak, -breastplate, -military-helmet, -rifle, -pistol…)
  that the figure does not use: editing one in Objects changes nothing he wears. The soldier's sunglasses are
  modelled into his sculpted head (operator/sculpt.js), and there are no glasses, watch or jewellery to wear. Wanted:
  (a) attach points on the human's rig file (head, eyes/face, ears, neck, chest, back, belt, hips, each wrist and
  hand, fingers, thighs, feet), each a bone and an offset, editable in Skeleton & IK (FEAT-175); (b) a kit item names a
  library object and its attach point; kitGear.js places those objects (fitted to the body's size and the sculpted
  head, garments draped as today), keeping its ladder (small kit up close only) and its rules (a helm hides a hat);
  (c) glasses (clear, sun, reading), a watch, rings, a necklace, earrings as library objects and kit choices; the
  sunglasses taken out of the sculpted head into an object; (d) an object from Objects (any, a user's own) can be
  worn by dragging it onto a figure in the Rig and choosing the point; (e) the gear's weight, protection and effects
  read from the object's parts where it has them (its material and mass), the tables the defaults. The FEAT-197
  wine-in-the-face case then uses real glasses. The test: change kit/headgear/hat in Objects and see the figure wear the
  changed hat; put glasses and a watch on a figure, save, reload.

- **FEAT-199** · done ([GS](../PLAN3.md#phase-gs--p0-objects-parts-and-species-p0objects): a recipe per level in the entry and the file — method (decimate, quad or voxel remesh, billboard, hand-made, imported), params, from, drop, materials, locked, stale; old entries read as decimate; the Levels node in the outliner with eye and lock, a level edited as the mesh; the full mesh's edit remakes the unlocked levels and marks the locked stale; every library object given levels by scripts/codeObjects.mjs (the user's choice, 2026-12-17: 275 objects, +32 MB in the repository; trees and plants end in cards, the rest in two decimations: objects/exampleLevels.js), checked; the 10 textured scans left (made in the browser only); (e) left to FEAT-197 and FEAT-198) · P0 · M — **Levels of detail defined up front, in the hierarchy and in the file**. Today LOD is a
  section of Objects (objects/panel.js drawLod: Generate 2 levels at ~50 % and ~20 %, preview buttons, a screen size
  each, Generate again, Remove); the entry keeps `lod: { thresholds, levels: [{ file, triangles, vertices }] }` with
  lod1.glb, lod2.glb… beside object.glb (objects/lod.js). How a level was made is not kept, a level cannot be edited,
  any edit of the full mesh drops them all, and no library object has levels yet. Wanted: (a) in the hierarchy, a
  Levels node under the object with LOD 0 (full), LOD 1, LOD 2…, each with its faces, method, screen size, an eye
  (preview) and a lock; selecting one makes it the mesh being edited (sculpt, fix, retopologise by hand); (b) a
  method per level: decimate, quad remesh, voxel remesh (PLAN3 GQ), a hand-made mesh, an imported file, or a
  billboard (impostor) for the farthest; per level small pieces dropped (buttons, straps) and materials simplified;
  (c) in the file each level's `method` and its parameters, `locked`, `from` (the level it was made from), so it is
  made again the same way; an edit of the full mesh remakes the unlocked levels and marks the locked ones stale
  instead of dropping them; (d) the library's objects given their levels (scripts/codeObjects.mjs), checked by the
  objects check; (e) the same levels used by FEAT-197's detail and FEAT-198's small gear.

- **FEAT-200** · in progress (2026-12-23, WP-E: the drone camp's bastions and tents modelled library objects, props/military/hesco-bastion, tent-command and tent-crew (scripts/makeCampFiles.mjs), laid by models/droneCamp.js and drawn over their hidden voxels, instanced, by render/villageDrawing.js; its small pieces the same (ops-desk, launch-pad, mast-foot, jammer-case, power-panel, lamp-pole, sandbag-wall: laid at the old prims' spots, their volumes within 17 % at 0.1 m: the script's --check); open check (the user, 2026-12-23: to be verified later): the tents' sizes (6 × 5 and 5 × 3.6 m, walls 1.9 m) and the crew tents' new places (r 5.4 m at ±120°, clear of the ring they used to cross); the Rig's motor launch a file; the swarms' shapes a figure file: [code-to-files](code-to-files.md); 2026-12-22: the bronze brazier a file with its parameters, its builder gone (props/lights/bronze-brazier and its two pieces, scripts/makeBrazierFile.mjs `--check`, PLAN3 HN 8); the creatures listed below as left (apes and monkeys, the giant spider, the dragon) are drawn from their figure files already (GY), the line was stale; the inventory of the builders left: PLAN3 HN "Inventory". [GW](../PLAN3.md#phase-gw--the-ships-and-the-sea-from-their-files-filesships): the ships and the sea: the kraken drawn and moved from its file (creatures/fantasy/kraken and its rig file kraken.rig.json, its grip and pull its contacts and force clips, FEAT-201; objects/krakenObject.js and the renderer's body and eye builders deleted), the dolphins and the whale from theirs (cetaceans.rig.json; render/cetaceans.js's lofting deleted), the torpedo the submarines fire from its file (the one torpedo of the library), the submarine's planes, rudder, screws and hatches from hers, the frigate's gun, bower anchor and capstan, port lids, wheel, rudder, lanterns, figurehead and launch from theirs (render/frigate.js's and frigateHull.js's builders deleted, held to the frigate's golden), the boats' library objects (the rowing boat, motor boat, sailing dinghy, canoe) and the world's boats' oars, rowlocks, outboard, paddle, mast, boom and tiller from theirs (render/rowBoatMesh.js; objects/codeObjects.js boat() deleted), the scene ready once their files are in; `codeObjects.mjs --check` checks their files (objects/fileCheck.js, GZ's). Left in that domain: the rest of the frigates and the pirate (her hull over its voxels, rig, sails, flags; the hull's format with FEAT-206), the boats' hulls (the shape they float by: their format with the frigate's), the submarine's hull, inside and crew, the shipyard and docks; [GX](../PLAN3.md#phase-gx--the-vehicles-and-aircraft-from-their-files-filesvehicles): the jet, the rocket truck, the tank, the helicopter, the plain car (one file for the car, the jeep, the truck and the cart, sized by its rig file) the luxury SUV (what comes off it, and off a plain car, drawn from its pieces) and the shaped cars (five family files, a long truck's among them, fitted to each car's size), the motorcycle and the bicycle, the train (a file for each place a car takes, its door leaf; the railway's textured materials kept as looks), the drones (the camp's, the operator's kit), the world's catapult (its arm fitted to its length, its bolt, the torch) and the city traffic's instanced bodies drawn from their library files and moved by their rig files, their builders deleted (the bake keeps uv and a builder's own texture: the helicopter's panels and bump); the crude helicopter and catapult builders deleted, their files the source; `codeObjects.mjs --check` validates such files; objects/vehicleParts.js moved to sim/vehicleGear.js. the spaceship drawn from her file over her hidden voxels (render/spaceship.js). Left: the catapult’s frame drawn so too (render/voxelShell.js). Left: the drone camp’s bastions and tents (its voxels, smoothed and textured, look better than a file of its boxes: modelled ones wanted), the brazier and the railway bridge’s concrete (the props’, the railway’s); [GY](../PLAN3.md#phase-gy--the-creatures-from-their-files-filescreatures): the creatures — the hoofed beasts and the fox drawn from their figure files, figure.glb beside each library object, objects/figureFile.js; their building code deleted; their objects made from the figures, checked as files with the figures (objects/fileCheck.js), read through the shared loader (render/fileModels.js); the boar's gore on the beasts' rig file (FEAT-201); the dogs, the cats, the squirrel, the rabbit and the mouse from their figures of parts (render/partFigures.js: each part once at the unit size, a breed or coat a variant: one mesh a shape, the husky, Malinois, wolf and leopard copies deleted), the birds and the snakes from theirs (a figure a species, its coats and sexes its variants; codeObjects.js bird and bakedObjects.js creature deleted), the phoenix from its figure (its feathers' seeds in the file). Left: apes and monkeys, the giant spider, the dragon; [HN](../PLAN3.md#phase-hn--the-kit-and-the-code-made-objects-from-their-files-kitfiles): the kit — its 70 objects and the pirate file recipes, objects/kit's builders deleted (~1,150 lines; every .glb the same to the bit as the code made it), operator/wornObjects.js drawing a worn object from its file (the same positions, normals and looks); operator/kitGear.js's tools, wands and hand weapons drawn from their kit objects' files (12 re-baked from its builders, 8 weapons re-baked and 9 new; every point within 2e-7 m, every material the same shared one), their builders deleted; codeObjects.js's 20 buildings and props and the 10 scans file recipes, their code deleted; `codeObjects --check` 175 match the code, 208 files → 74 and 318; then the tools', wands' and weapons' files read when a figure first carries one (not before every scene: 903 KB, FEAT-210), and the ground cover (mushrooms, grass tufts, flowers), the web spider and the reef bed drawn from figure.glb beside their objects (render/coverFigures.js; render/groundCoverMeshes.js and render/seabed deleted; every attribute the same to the bit): 74 → 68 and 324. Left: kitGear's shields, armour, cloth over it, footwear, helmets, masks and scabbard, rig.js setSword's blades, agentKit's data in the entries; 67 bakes of what the world builds from parameters and seeds (trees, village props, voxel models, containers, the climbing rock …: they want a file form that carries parameters first, PLAN3 HN 'Left, and why'), and the frigate; src/models' shapes (part 2) not started) · P0 · L — **The files are the source: no models built in code**. FEAT-177 baked the code-built Added 2026-12-18 (the user asked whether anything covers src/objects/kit): the kit is not file-first yet. src/objects/kit (10 files, ~1150 lines: weapons, shields, headgear, armour, garments, tools, worn gear) still builds each object as pieces in code; scripts/codeObjects.mjs writes them into public/library/objects/ and `--check` holds the files to the code (they are among the 175 that "match the code", against 208 whole files). And the kit a figure wears or holds is still drawn from code, not from those files: ai/agentKit.js's data (HAND_WEAPONS, SHIELD_KINDS, HEADGEAR, ARMOUR_LAYERS, OVER, FOOTWEAR, TOOLS, WANDS) and operator/kitGear.js's drawing. To do: each kit object's recipe `file: true` (objects/fileObjects.js), its code deleted; agentKit's data as each object's entry (mass, grip, attach point, layer) read from the library; kitGear (and wornObjects, sculpt's fitting, rigEvents) drawing the library's files; compared to the bit with the code before it goes (as GZ/GX did). The same for the rest of the 175 code-made objects (objects/codeObjects.js, examples.js). In progress in HN (2026-12-18): the kit's objects files, the worn objects, tools, wands and hand weapons drawn from them, 30 more objects file-first; the kit's files read lazily; the ground cover, web spider and reef bed from their files; 68 still made by code (above). Decided by the user 2026-12-19 (PLAN3 HN): the trees, plants and climbing rock stay procedural; the carrier, the port and the other fixed-shape kinds become files of their own (their parameters the layout parameters of one file); the village props one file each, a placement’s variety cheap parameters (tint, count, lids, load, length, logs, stripes) declared in the file and the type, shown by the editor, set by the assistant (describe, placeObject, setParams) and saved in the scene. Done in HN 2026-12-19: the 12 village props from their files (1c32e5f1; their builders and 11 recipes deleted; compared at seed 1 within 2.4e-7 m), the carrier’s flight deck (7e5791da; its shape code deleted; props, sea, portals and fire the same); codeObjects --check 68/691 → 57/720, src/models reading a file 22 → 24. Left: the jet, below deck, the port, rowing boat, catacombs, furniturePieces, the 18 voxel models, containers, candle, spike strip, window, clothesline, drone desk, jammer.
  models into library files (public/library/objects), but the code that builds them is still there and is still what
  the game draws: objects/krakenObject.js copies render/kraken.js's shape, shipObject.js, creatures.js,
  bakedObjects.js, bakedModels.js, primsObject.js, codeObjects.js do the same for the ships, animals, buildings,
  props and machines, and `codeObjects.mjs --check` only says that the files match the code. Wanted, domain by domain
  (the ships and the sea, the vehicles and aircraft, the creatures, the buildings, props, trees and machines; the
  kit in FEAT-198): the renderer and the simulation load the library object and its rig file (FEAT-176, GR) and
  draw and move that, at the same look and cost (shared geometry, instancing, its levels, FEAT-199); then the
  building code is deleted, the file is what the user edits, and the check checks the files (valid, rigged, their
  levels made) instead of comparing them with code. Engine code that only lived beside the models moves to its
  domain (objects/vehicleParts.js: a vehicle's running gear from its pieces, to src/sim). Measured per domain:
  load time, draw calls, frame time before and after.
  *In progress, buildings, props, trees and machines (PLAN3 GZ, `filesProps`)*: render/fileModels.js reads an
  object's files (its .glb and levels, in node too) and makes its pieces' geometries; the terminal's STS crane and
  straddle carrier, the camp's wind turbine and radio mast are drawn from their files (their builders and recipes
  gone), and so are the tea cup, the loose drum and crate, and the designed examples (crate, drum, cone, ball, pot,
  the doors, street lamp, traffic light, pickups), and `codeObjects.mjs --check` checks an object no code makes as a file (objects/fileCheck.js). Left: the
  trees and plants, the voxel buildings, the village and city kits, furniture, the lamps, CCTV and the other props (GZ's
  "Left" says why each is not a straight swap).
- **FEAT-201** · in progress ([GV](../PLAN3.md#phase-gv--forces-from-a-rigs-animation-rigforces), `rigForces`: the format, the engine, the Rig's Forces, the dragon's walls and the strikes and kicks moved; the cranes' and carriers' lifts moved in GZ (`filesProps`: hoist motors in cranes.rig.json, golden-tested); the boar's gore moved in GY (`filesCreatures`: the tusks' contact and the gore clip in beasts.rig.json, golden-tested); the kraken's grip and pull in GW (kraken.rig.json, golden-tested) and the vehicles' rams and the tank's push in GX (vehicle.rig.json, tank.rig.json, golden-tested); the flyers' lift (a `lift` track kind: the dragon's and the phoenix's wings over a wingbeat, the helicopter's rotor, with a `flight` block in their rig files) handled by the Rig's physics, FEAT-179. Left: the martial arts' moments and speeds read by the AI from human.rig.json (checked against it now; the rig files load after ai/closeCombat.js spreads its table, so it wants a lazy read), a contact's pressure as a tear load on sails, cloth and skins (GN, FF), the flyers' lift in the world's own flight (only the Rig's stage uses it)) · P0 · L — **Forces from a rig's animation, in its rig file, handled by the physics**. Today the
  simulation moves the joints (FEAT-176), and where an animation pushes on something it is coded by hand per
  creature or machine: the kraken's arms gripping and pulling the ship (sim/kraken.js, 2 MN of muscle), the dragon
  breaking walls, the close-combat strikes, the cranes lifting. Wanted: (a) **contacts** on a bone or hit zone, each
  with a shape and area (a fist, a sucker, a claw, a spreader, a tyre's patch); (b) in a clip, keyed over time, which
  contact pushes, grips or pulls, its direction and force, or a joint **motor** with its maximum torque, so a load
  resists it (an arm pushing a heavy container is held back); (c) the physics takes it from there: the pressure is
  the force over the contact area, given to the one impact and damage model (sim/ballistics.js resolveImpact, the
  destruction of DC, the ship's hull, sails and cloth of GN, soft bodies) as a dent, a breach, a tear, a joint
  broken; the other object answers by its mass and friction (pushed, lifted, crushed or not moved); (d) in the Rig:
  the forces drawn as arrows and the pressure read out while a clip plays, against a test object, as Hit it does;
  (e) the hand-coded cases moved onto rig files: the kraken's grip, the cranes' and carriers' lifts, the dragon's
  walls, the strikes and kicks, a vehicle's push. Tests: each case gives the same result as its code did.

- **FEAT-202** · in progress ([HA](../PLAN3.md#phase-ha--digits-muscles-and-the-lod-per-joint-rigdetail), `rigDetail`: the format, the human's digits, poses, toes and working muscles by the LOD, the Rig's View › Forces and LOD and the lods in Skeleton & IK, the assistant's tools, measured; the fingers' own contacts for FEAT-201 (the knuckles a punch lands on, each digit's grip force) and a grip solved on the held thing's mesh, its solve warmed while the page loads (2026-12-23, WP-H: figureDetail.js warmGripSolve, so the first grip in play has no ~230 ms hitch; test/gripWarm.test.js); the other domains' rigs left to their domains) · P0 · L — **The human's rig by the LOD: fingers, toes, face and muscle up close**. Today the
  ladder (render/people.js RUNG: close, near, figure, crowd) already steps the face (expressions, eyes, mouth at the
  close rung; blinks near; painted beyond), the skin's detail, the fat and muscle swinging (operator/rig.js
  jiggleStep, PLAN3 FH, close only), the hair and the cloth. But the skeleton is the same at every rung and has no
  fingers or toes: a hand is one bone (operator/rig.js BONES: handL/handR; the fingers sculpted in one pose, a grip
  by turning the whole hand), a foot one bone; and the muscles only swing, they do not work. Wanted: (a) **hands**:
  finger bones (three joints a finger, the thumb's own base) with IK and poses (open, relaxed, fist, grip on a
  weapon's or tool's handle, pinch, point, a climber's crimp), from the held object's grip in its rig file; the
  fingers' contacts for FEAT-201 (a punch's knuckles, a grip's force); (b) **feet**: the toes bending at the ball
  (walking, running, tiptoe, climbing), bare feet showing it; (c) **muscles that work**: bulging and hardening
  under load (the biceps lifting, the calves on tiptoe, the forearm gripping, the neck straining), by the joint's
  torque from the animation and FEAT-201's forces, on top of FH's fat and muscle swinging; veins up under
  strain (skinShader.js already draws them); (d) the face as today, its muscles tied to (c) (a strained face);
  (e) **all by the LOD** in the rig file and the quality setting: close: every finger and toe joint, the muscles
  working and swinging, the face alive; near: the hand's pose as a whole (fist, open, grip) blended, no toes, no
  muscle work; figure and crowd: none of it, the skeleton's own bones only. Measured: the bones' and skinning's
  cost per figure at each rung; the crowd and squads not dearer.
  **General, not the human's five fingers**: nothing above is fixed to a human. The digits, their joints and the
  muscles are the rig file's own (FEAT-175 skeleton editing): an alien with three fingers and two thumbs, a
  creature with four toes, a hand of tentacles, a dragon's claws, a robot's gripper; poses and grips named on the
  rig and mapped to whatever digits it has. **What is relevant at which LOD is set per bone, chain and muscle in
  the rig file** (a `lod` field: the furthest rung it is simulated and drawn at), editable in the Rig workbench's
  Skeleton & IK and by the assistant's rig tools; the human's file the defaults above; the quality setting can
  only lower it.

- **FEAT-203** · done (HB: the ragdolls from the files, the horse, the workbench, the LOD; the car's, helicopter's and boats' cores from their rig files' `core`, physics/rigCore.js) · P0 · M — **A ragdoll is the rig file's, for any rigged thing**. physics/ragdoll.js is already
  generic (createRagdoll: capsules on bones, ball and hinge joints with limits, mass shares), but each kind's spec
  is built in code: physics/dragonRagdoll.js builds the dragon's (its spine, legs and wing plates, their joints,
  limits and masses, the wings' air drag) from ai/dragon.js PLAN, and humanRagdollSpec (physics/ragdoll.js, used by
  operator/ragdoll.js and sim/bodyRagdoll.js) the human's; no other creature can go limp. Wanted: a `ragdoll` section
  in the rig file (per bone: its body's shape and size, its mass share, the joint to its parent with its type and
  limits; drag plates for wings, fins, sails of skin), edited in the Rig workbench (Skeleton & IK, Physics) and shown
  in View (FEAT-173: the bodies and the joints' cones); one loader building the ragdoll from it; the dragon's and
  the human's specs moved into their files with the same results (a golden test: the same fall, the same pose
  after it), then physics/dragonRagdoll.js and humanRagdollSpec deleted; any rigged creature (an animal, the
  phoenix, an alien) going limp from its own file. By the LOD (FEAT-202): far off, fewer bodies (a limb one
  capsule). The same for the vehicles' and boats' cores where their shapes are code (physics/carCore.js,
  heliCore.js, boatCore.js): their bodies from the object's pieces and rig file (with FEAT-200).

- **FEAT-204** · done (HD: a piece saved as a tagged garment in Objects, the soldier wearing the pirate's hat, jacket, breeches and boots: rigid at the head, cloth fitted and skinned to his bones, what they replace hidden, his weather, stains, LOD and ragdoll, the Rig and the assistant; his own boots, legs and uniform cut where covered; his glasses, pack, headset and scarf on and off (Rig toggles, the assistant's kitItem; the headset and scarf by his head and body drawn bare); fitted to his sculpted shape (his muscle and fat, his proportions; fitted again when it changes) and its loose cloth simulated close up (LiveCloth at the close rung, skinned past it); WP-D (2026-12-23): the pack a library object (kit/tools/backpack: his sculpt's, what hangs on it its pieces), the kit's cloaks, surcoats, tabards and hood worn through the fit, the military helmet a library object and a rigid garment; the browser comparison of the soldier, the knight and the kit's cloaks is left for a stronger PC) · P0 · L — **A piece taken off one figure and worn by another**. An object split into pieces
  (FEAT-181), such as the pirate made from a picture, has his hat, jacket, trousers and boots as pieces. A piece can
  already be saved as its own object (objects/library.js promotePiece), and FEAT-198 lets a figure wear any object
  at an attach point, but rigid on one bone: a jacket taken from the pirate would not fit the soldier, bend with his
  arms or move as cloth. Wanted: (a) in Objects, a piece saved as an object **tagged by what it is** (garment:
  headgear, jacket, shirt, trousers, boots, gloves, belt; gear; weapon) and its material, the tag proposed from the
  piece's name and place on the body, the user's to change; (b) **wearing it on another figure**: a garment is
  fitted to the new body (retargeted from the source body's surface to the target's by its offset over the skin,
  sized to his measurements and his sculpted shape), its skin weights taken from the new body, and it moves as
  cloth where it is cloth (operator/clothFigure.js drapedPiece, sim/clothPattern.js: a jacket's skirt and sleeves,
  a cloak) and rigid where it is stiff (a hat's brim, a boot's sole, armour plates: FEAT-198's attach points);
  layered over what he wears (under and over: a jacket over his shirt, his own one hidden where it is covered);
  (c) in the Rig, drag the object onto the figure (FEAT-198's Wear), or choose it in Gear; saved with his kit and
  loaded again; (d) the assistant can do it ("give the soldier the pirate's hat and boots"); (e) the wet, mud and
  stain maps (FEAT-197), the LOD (FEAT-199, FEAT-202) and the ragdoll (FEAT-203) work on it. The test: the pirate from
  the picture split, his hat, jacket and boots saved and tagged, the soldier wearing them, walking, crouching and
  falling limp with them on; screenshots side by side.

- **FEAT-205** · in progress (2026-12-22: (b) done: the spell hall's acts the generic `spell` action (SPELL_HOOKS gone), no film and no scene file names a hook; the "other hooks" left below (enters, steps, fights, ropes; the intro's docks, yard and kraken) were data since HE and src/intro, src/office, src/spellHall are deleted (PLAN3 HE, last note); left: (c) land as data, the railway as scene objects, page scenes; (e)(3) the sub's and frigate's layouts, (8) the city generator, (11) src/models' shapes (FEAT-200). PLAN3 HE: (a) and (b) done for main.js, the editor, the scripts and the intro's and office raid's films; (d) done for the place builders: src/scenarios.js's table reads every scene from its file and smithyPlace, surveilScene, heliBattle, scenes/heliTreeFall, scenes/rescueTeam, campIsland, portCity, fantasyWorld and the intro's, office raid's and spell hall's scene builders are deleted, each compared first (the same data, the same world); (c) and the rest of (b) left; (e)(1), (2), (4), (5), (7) and (10) done in HE: the films all data, one director in cinema/ (src/intro, src/office, src/spellHall deleted), the railway's and the coast's numbers in the Port city's files, the groom presets in the library) · P0 · L — **Scenes from their files, not from code**. The audit of src/ ([code-to-files.md](code-to-files.md), 2026-12-17): every scene has a file, but src/scenarios.js's `SCENARIOS` and the place builders (smithyPlace, surveilScene, heliBattle, heliTreeFall, rescueTeam, campIsland, portCity, fantasyWorld, the intro, office and spell-hall worlds) are still what runs. (a) Files are the source: main.js, the editor, the film stages and the scripts open the scene files (async); `scenes.mjs check` validates files; the same for stories, groups and agents. (b) The films' named hooks become generic script actions (order or damage a vessel, raise a creature, set a rig control), one film path and one director in cinema/. (c) World land as data (`LANDS`), the railway as scene objects, page scenes (camp.html). (d) The place builders deleted, leaf scenes first. Packages WP-S0, WP-1, WP-7 there. (e) Checked by the user 2026-12-18 after HE deleted the place builders (5e10e6f2), still to do: (1) **Done (HE)**: public/library/grooms/species.groom.json (moved out of the examples; scenes.mjs's kinds without grooms/; read by sim/groomPresets.js, its file written for public/library/grooms/). Was: public/examples/grooms/species.groom.json is the animal coat presets (FEAT-180; sim/groomPresets.js, the Rig's Groom "Save as species preset"), data but not an example: each preset into its species' rig file (or the library), the examples folder without it. (2) **Done (HE)**: src/scenarios.js deleted, its importers read the files (test/scenes.js, editor/sceneKeys.js diskSceneTable), the feast's shots its file's view.shots, the crag's rock a test fixture. Was: src/scenarios.js is left as a 100-line shim (SCENE_KEYS read through diskScene, helpers re-exported) because 128 test files and a few src files import it: point them at editor/sceneKeys.js, its data (the lake house's weathers, FEAST_SHOTS, CRAG_ROCKS) into files, delete it. (3) src/sub and src/ship: the simulation (dynamics, crews, torpedoes, guns, tactics, damage) stays code, but their layout data become files: vehicles/sub/layout.js SUB (dimensions, decks, compartments, 422 lines), vehicles/ship/frigateLayout.js (996 lines, partly in the frigate's rig file). (4) **Done (HE)**: the intro's and the office raid's films name no hook: every enter, step, cue, condition and shot point a generic action, condition or spot (cinema/vesselActions.js: berth, under way, at sea, off stage, approach, place, the yard's captain and spots, far side, apart; cinema/worldActions.js: cars, the helicopter, ropes, the building, gas, flares, clocks, the weather's ramp, blacks, the hand-over); one director, cinema/filmDirector.js, set by each film's `director` data; cinema/filmRuns.js plays them headless; src/intro, src/office and src/spellHall deleted (their player, hold and the spell hall's film, rules and actions in cinema/). Hashed before and after: office 72d7a278f94f (end 284.4), spell hall bdd0fc2031bc (394.6), intro 1b504382264b (313.2), the same. Earlier in HE: HALL and CAST, OFFICE, MOTORWAY, GUARDS, GUARD_ARMS and the intro's places and night are their scene files' (officeScene.js, spellHallScene.js, introScene.js, officeFilm.js, spellHallFilm.js deleted; the weathers were the files' already); 15 office hooks that were a condition or a point are data (Conds, a new { past }, Spots); the spell hall on cinema/filmStage.js; the films play the same (their runs hashed before and after: equal). Left: the other hooks (enters, steps, fights, ropes; the intro's docks, yard and kraken) and one director. Was: src/spellHall and src/office: the builders are gone, their films' directors/scripts and constants (HALL, CAST, OFFICE, MOTORWAY, GUARDS, the weathers) are left: finish (b) (the hooks as generic script actions, one director in cinema/), the positions and names into the scene files, then the folders mostly go. (5) **Done (HE), the numbers**: public/examples/scenes/portCity/railway.json (TRACK, STATION, a station's plan, RAILWAY_LEN, RIVER, BRIDGE, RIDGE, CROSSING, the bed's profile; the line's stations, speeds and signal offsets; TRAIN) read by world/transport/rail/plan.js, line.js, trainData.js; public/examples/scenes/portCity/coast.json (levels, places' frames, quay, yard, spur, highway, ramp, kinds of ground and their materials) read by models/portCoast.js; the line, the train (1-4 cars: colliders, seats, doors) and the five places as built compared before and after: the same. The track geometry and the surface functions stay code (their shapes' few literals with them); the places' frames are also the scene's zones (the city's height 29 there, 32 in the coast file). Was: src/rail: the railway as scene objects (WP-7, not started): world/transport/rail/plan.js (TRACK, STATION, RIVER, BRIDGE, RIDGE, CROSSING), world/transport/rail/line.js, vehicles/train/trainData.js (TRAIN, seats, doors) and models/portCoast.js into files. (6) Render geometry is FEAT-200's, not this item's: 156 of 248 src/render files still build geometry with THREE in code (cityProps 48 shapes, church 32, enemies 30, frigateCrew 22, props 17, ossuary 14, doors 12, waterworks 11, torches 10, heliMesh 10, campPower 10): a sweep under FEAT-200, shaders and drawing logic staying code. (7) **Done (HE)**: seeded; on other seeds the contact is the yard's patrol, as it should be, never the guard at the monitors (the test checks it). Was: test/surveil "the guard at the monitors" is flaky (fails about 2 runs in 5, on the code before HE too): seed it as HJ did the animals. (10) done in HE: the films all data, one director in cinema/ (src/intro, src/office, src/spellHall deleted), the railway's and the coast's numbers in the Port city's files, the groom presets in the library) · P0 · L — **Scenes from their files, not from code**. The audit of src/ ([code-to-files.md](code-to-files.md), 2026-12-17): every scene has a file, but src/scenarios.js's `SCENARIOS` and the place builders (smithyPlace, surveilScene, heliBattle, heliTreeFall, rescueTeam, campIsland, portCity, fantasyWorld, the intro, office and spell-hall worlds) are still what runs. (a) Files are the source: main.js, the editor, the film stages and the scripts open the scene files (async); `scenes.mjs check` validates files; the same for stories, groups and agents. (b) The films' named hooks become generic script actions (order or damage a vessel, raise a creature, set a rig control), one film path and one director in cinema/. (c) World land as data (`LANDS`), the railway as scene objects, page scenes (camp.html). (d) The place builders deleted, leaf scenes first. Packages WP-S0, WP-1, WP-7 there. (e) Checked by the user 2026-12-18 after HE deleted the place builders (5e10e6f2), still to do: (1) **Done (HE)**: public/library/grooms/species.groom.json (moved out of the examples; scenes.mjs's kinds without grooms/; read by sim/groomPresets.js, its file written for public/library/grooms/). Was: public/examples/grooms/species.groom.json is the animal coat presets (FEAT-180; sim/groomPresets.js, the Rig's Groom "Save as species preset"), data but not an example: each preset into its species' rig file (or the library), the examples folder without it. (2) **Done (HE)**: src/scenarios.js deleted, its importers read the files (test/scenes.js, editor/sceneKeys.js diskSceneTable), the feast's shots its file's view.shots, the crag's rock a test fixture. Was: src/scenarios.js is left as a 100-line shim (SCENE_KEYS read through diskScene, helpers re-exported) because 128 test files and a few src files import it: point them at editor/sceneKeys.js, its data (the lake house's weathers, FEAST_SHOTS, CRAG_ROCKS) into files, delete it. (3) src/sub and src/ship: the simulation (dynamics, crews, torpedoes, guns, tactics, damage) stays code, but their layout data become files: vehicles/sub/layout.js SUB (dimensions, decks, compartments, 422 lines), vehicles/ship/frigateLayout.js (996 lines, partly in the frigate's rig file). (4) **Done (HE)**: the intro's and the office raid's films name no hook: every enter, step, cue, condition and shot point a generic action, condition or spot (cinema/vesselActions.js: berth, under way, at sea, off stage, approach, place, the yard's captain and spots, far side, apart; cinema/worldActions.js: cars, the helicopter, ropes, the building, gas, flares, clocks, the weather's ramp, blacks, the hand-over); one director, cinema/filmDirector.js, set by each film's `director` data; cinema/filmRuns.js plays them headless; src/intro, src/office and src/spellHall deleted (their player, hold and the spell hall's film, rules and actions in cinema/). Hashed before and after: office 72d7a278f94f (end 284.4), spell hall bdd0fc2031bc (394.6), intro 1b504382264b (313.2), the same. Earlier in HE: HALL and CAST, OFFICE, MOTORWAY, GUARDS, GUARD_ARMS and the intro's places and night are their scene files' (officeScene.js, spellHallScene.js, introScene.js, officeFilm.js, spellHallFilm.js deleted; the weathers were the files' already); 15 office hooks that were a condition or a point are data (Conds, a new { past }, Spots); the spell hall on cinema/filmStage.js; the films play the same (their runs hashed before and after: equal). Left: the other hooks (enters, steps, fights, ropes; the intro's docks, yard and kraken) and one director. Was: src/spellHall and src/office: the builders are gone, their films' directors/scripts and constants (HALL, CAST, OFFICE, MOTORWAY, GUARDS, the weathers) are left: finish (b) (the hooks as generic script actions, one director in cinema/), the positions and names into the scene files, then the folders mostly go. (5) **Done (HE), the numbers**: public/examples/scenes/portCity/railway.json (TRACK, STATION, a station's plan, RAILWAY_LEN, RIVER, BRIDGE, RIDGE, CROSSING, the bed's profile; the line's stations, speeds and signal offsets; TRAIN) read by world/transport/rail/plan.js, line.js, trainData.js; public/examples/scenes/portCity/coast.json (levels, places' frames, quay, yard, spur, highway, ramp, kinds of ground and their materials) read by models/portCoast.js; the line, the train (1-4 cars: colliders, seats, doors) and the five places as built compared before and after: the same. The track geometry and the surface functions stay code (their shapes' few literals with them); the places' frames are also the scene's zones (the city's height 29 there, 32 in the coast file). Was: src/rail: the railway as scene objects (WP-7, not started): world/transport/rail/plan.js (TRACK, STATION, RIVER, BRIDGE, RIDGE, CROSSING), world/transport/rail/line.js, vehicles/train/trainData.js (TRAIN, seats, doors) and models/portCoast.js into files. (6) Render geometry is FEAT-200's, not this item's: 156 of 248 src/render files still build geometry with THREE in code (cityProps 48 shapes, church 32, enemies 30, frigateCrew 22, props 17, ossuary 14, doors 12, waterworks 11, torches 10, heliMesh 10, campPower 10): a sweep under FEAT-200, shaders and drawing logic staying code. (7) **Done (HE)**: seeded; on other seeds the contact is the yard's patrol, as it should be, never the guard at the monitors (the test checks it). Was: test/surveil "the guard at the monitors" is flaky (fails about 2 runs in 5, on the code before HE too): seed it as HJ did the animals. (8) src/city: crowd, traffic, police, riot, pursuit and life are the city's simulation and stay code; its generator (plan.js's sizes and rules, layout.js, streets.js, furnish.js, indoor.js, cityPlace.js) still makes the Port city's streets, plans and furniture from a seed in code: the rules into a data file, the generated city (streets, plots, the 61 building sets: 3 are files so far, HI feb43a45) saved into the scene's file, the generator kept only as an editor tool that writes files. (9) src/harbour/terminal.js is the container terminal at work (cranes, straddle carriers, the boxes' flow) and stays code; its layout already comes from the Port city's file: check it holds no geometry or positions of its own. (10) **Done (HE)**: the statue's library entry's `solid`, read by models/buildingFile.js objectEntry; the build compared equal. Was: src/models/data/gothicStatue.js is generated data (the scanned statue's solid cells as a bitset) in a .js module: into the statue's library object as a file. (11) src/models: 170 .js files, only 19 read their shape from a file. A model kind is two things: engine code (voxelizer, terrain, terrainLayer, composite, meshTools, the building/object file readers, which stay) and a shape plus its parameters, which is FEAT-200's to move into library files; the ~150 others still build their shape in code (largest: climbRock 804 lines, tree 582, carrier 488, port 478, fantasyIsland 454 (LANDS, (c)), furniturePieces 397, groundTakeover 370, rowBoat 329, portCoast 329, catacombs 329). End state: models/ holds the engine code and a generic file-backed model; a kind is its library file plus, where it needs one, a small behaviour hook (doors, ignition, rides).
- **FEAT-206** · in progress ([HH](../PLAN3.md#phase-hh--a-kinds-numbers-layout-and-routines-in-its-rig-file-rigtuning): the engine pieces done — R1 the `tuning` section and its table editor (`tuningOf`, `tuned`), R2 rig discovery by `public/examples/rigs/index.json`, R3 the `layout` section (frames, points, boxes, spaces, tables, parts) edited in the Rig workbench and by the assistant; proven on the tea cup, the gun rest and the train's parts; R4 (routines: clock, timer, near, threshold; the film's conditions and actions) and R5 (munitions as data) done. The domains, in part (2026-12-23): tuning groups ('gun.gasV') so one rig holds a kind's several tables; WP-2 the frigate's eleven tables (guns, sails, hull, damage, fire, battle, tactics, anchor, crew, rigging, yard), the submarine's four and the torpedo as a munition, the kraken's; WP-3 the train's EMU and (2026-12-23, second pass) the vehicles: the tank's drive, crush, armour, crew, target weights, fire-control watch and range danger (tank.rig.json, 44 keys), the helicopter's flight, tactics and target weights (heli.rig.json, 63), the motorcycle's, bicycle's and riding numbers (motorcycle.rig.json, 53), the rocket truck's pod, the naval launcher and the catapult (new rig files); WP-4 done: the dragon's five tables, the phoenix's AI, the volcano's wake a rig routine (a near event on a moving dragon); WP-5 the drawbridge's numbers and the feast's hours, show and fire breath, then the smithy's forge, heats, contact, pace and danger, the cenote's weather and the climbing gym's hours, drinks and day (three new rig files); each the code's to the bit (test/rigTuningMoved.test.js). The workbench's Tuning shows grouped tuning under one header per group, its keys without the group's name, each group folded or unfolded (WP-F, rig/rigTuning.js tuningSections). Left: WP-3's rounds, rockets and missiles as munitions (the tank's and the helicopter's arms: their lumped drag wants a reader that flies the same), the SUV and small tools; WP-2's nations, sub layout sizes, drills and the shipyard's routine; WP-5's fairground routine (no table: its numbers inline), the smithy's WEAPONS list; and routines beyond the volcano's · P0 · L — **A kind's numbers, layout and routines in its rig file**. The same audit: the kinds' constant tables (`TORPEDO`, `SUB_SIM`, frigate `HULL`/`SAIL`/`GUN`, `TANK`, `BIKES`, `EMU`, `SPIDER`, `TEA`, …), their layouts (frigateLayout, subLayout: stations, hatches, ladders, decks, hull lines) and their routines (smithy, feast, fairground, shipyard, drawbridge, volcano) are code. (a) A `tuning` section (unit, range, note; a table editor in the Rig workbench; `tuningOf`), (b) rig discovery by an index (no code edit for a new kind), (c) a `layout` section, (d) richer rig events on the film script's conditions and actions (clock, timer, kind near, threshold; emit, set, spawn, act sequence), (e) munitions as data (rounds, rockets, missiles, torpedoes). The torpedo, frigate, sub, train, vehicles, creatures and places then move by domain. Packages WP-R0, WP-2 … WP-5 in [code-to-files.md](code-to-files.md). WP-O (2026-12-23): the container terminal: its vessels, calls, gaps and merges in Port City's scene file, its operation's numbers in cranes.rig.json, src/world/transport/port/terminal.js only the behaviour ([port-city](../../engine/world/port-city.md#the-container-terminal-at-work)); the agent kit presets as files, public/examples/kits/ ([clothes-and-kit](../../engine/people/clothes-and-kit.md))

## Open requests

- **FEAT-211** · in progress (2026-12-21: `setObjectPieces { use }` sets a piece's rig use; `getObject` lists each piece's use and rig; `objectRig` reads the rig its pieces make) · P2 · S — **Each piece says what work it starts: piece uses in the assistant and the editor**. Requested 2026-12-21: the pieces a split makes (hair, head, garment, cloth…) should lead straight to the work on them, so styling and animation can start there. Built already: pieces with tags, material and physics (`objects/pieces.js`, `proposePieceSplit`); a piece's `rig.use` set in the Objects panel Pieces and the rig it prepares (`objects/rigPrep.js` `prepareRig`: rigid, pivot, cloth, line, bend, flutter, hang, garment, gear); `promotePiece { garment }` with its garment tag (`objects/garmentTag.js`), worn by a figure (`operator/garmentWear.js`, `wearGarment`). Added: `setObjectPieces { use: { piece, use, axis?, pin? } }`, the `use` and `rig` reads in `getObject`, and `objectRig` (read): the bones, IK chains, part uses and summary that `prepareRig` makes from the pieces. Left: a `head` hint in `proposePieces` (head/face/skull tagged `head` beside creature part); assistant tools to save the prepared rig file and make its group (today only the Objects panel's buttons do that); the split proposal showing what work each piece starts.
- **FEAT-212** · open · P2 · M — **Mesh to hair: a hair piece becomes a groom**. Requested 2026-12-21. Today a hair, beard or mane piece gets only role `hair` (flutter physics). The groom (regions, brushes, shells and cards: `sim/groom.js`, `rig/groomPanel.js`, `operator/hairGroom.js`) works on the Rig's humans, dogs and animals, not on a library object. Add an Objects tool that turns a hair piece on an imported or generated bust into a groom our brushes can edit: the hair area from the piece's faces (no repainting the model green), strands with a flow from the piece's shape and its texture streaks, regions (scalp, brows, beard), cards drawn on the Objects stage and in the world, the brushes on the object, and the baked hair piece hidden or kept. Approach: Mesh2Hair (MIT; [open-source-tools.md](../../engine/open-source-tools.md#mesh2hair): skin/hair separation, geodesic macro-locks, Blender-style curve brushes). After A15 its WebGPU/TSL parts fit directly; before that, port the plain maths. Test: a TRELLIS.2 bust with a hair piece becomes a groom with editable strands, in the Objects stage and in a scene; the groom is saved with the object.
- **FEAT-213** · in progress (2026-12-22: `src/objects/headFace.js` pure module (head piece detection, simple jaw/lids/eyes rig, normalize/store/resolve, viseme re-exports), `Head` section in the Objects panel with make-face, expression, speech line and track, `headFace` kept on the entry by normalizeEntry) · P2 · M — **Mesh to head: a head piece speaks and shows its face**. Requested 2026-12-21. Today a head model with ARKit morph targets plays a lip-sync track in the Objects module (`playLipSyncTrack`: mouth shapes, head turn, gaze; the track from a video by MediaPipe Face Landmarker, `rig/faceMocapRun.js`), but there is no `head` piece use, no preview on the Objects stage, no expression controls for a head without morph targets, and no audio-driven lip sync from a speech line. Add: the `head` tag (and eyes, teeth) in the split proposal; a Head section on the Objects stage that lists its morph targets and plays a stored track or a recorded speech line; a simple jaw, lids and eyes rig from the piece's shape when the mesh has no morph targets; audio-driven lip sync: a recorded line (a WAV, or a Voicebox line) → visemes (Rhubarb Lip Sync, MIT, is the noted option) → `jawOpen` and the mouth shapes. Test: a head piece plays a video's tracked lip sync and a recorded line's speech in the Objects stage, with morph targets and without; saved with the object.

- **FEAT-207** · done ([HG](../PLAN3.md#phase-hg--a-reef-painted-with-the-terrain-editor-reefpaint), `reefPaint`: (a)–(f) as asked, the Reef scene a terrain file; 2026-12-23, WP-J on the user's terrain edits: each reef brings its small fish as a swarm region of the Swarm brush (models/reef.js `reefSwarm`: damselfish, chromis, anthias, sardines; posed in the GPU by render/swarms.js, spawned in 16 m chunks within 45 m of the eye; made when the terrain builds, gone with the reef; × its life), the Reef brush has a strength (0..1) as the other brushes, and a reef painted on a taken-over ground (laid again in place) no longer doubles its sea-life areas: its life and its bed's dressing are laid again (sim/seaLife.js `relaySeaSpawns`). Then (the user, 2026-12-23: one fast fish system, uniform in the engine): the GPU swarms scatter: sim/swarmThreats.js gathers what scares any swarm species (the sea life's school obstacles: swimmers, sharks, dolphins, whales, hulls, frigates, submarines, torpedoes; people on foot, you, the eye; a splash or a noise ≥ 85 dB), keeps each for a fading 2 s and packs the 8 nearest the eye into one uniform array (`uThreat`) every species' material shares; render/swarms.js's vertex shader pushes each fish or insect out of their spheres (fish mostly sideways) and turns it to flee, and it drifts home as the threat fades. The reef's CPU schools cut: a reef keeps one boid school (40 fish) only where it has a shark to hunt it (the bait ball), its groupers, octopuses, crabs, rays and jellies kept (each reacts on its own); its small fish are the swarm. An area's Wildlife field naming swarm species (or `fish`, `insects`) gets them over the area (models/terrain.js `areaSwarms`, its density per hectare). Node, the Reef scene's reef (90 × 80 m), the eye over it: stepSea 1.75 → 0.20 ms a step (10 schools, 474 boid fish → 1 school, 40), the threats' gathering 0.002 ms a frame; on the GPU 269 swarm fish in 4 instanced draws (capped per species by the tier). Left for a browser run: the reef's draw calls and GPU ms with its fish, above and below, and the scatter seen) · P1 · M — **A reef painted with the terrain editor, where there is sea**. Requested 2026-12-17: the reef (the Reef scene's coast, models/seaLife.js `reefCoast`, built in code) is something to draw in Terrain mode. Today Paint has a coral surface and the areas a "Reef" preset (terrainPanel.js: an ellipse 2.5 m down, painted coral). (a) A Reef brush and area that act only under water (where the sea or a lake is; on land nothing, or a warning): the bed lowered to a few metres, rocky outcrops, a crest along the seaward edge, the slope to deep water, coral heads, seagrass, kelp on the slope; strength and size as the other brushes. (b) The reef's life comes with it: the area carries a sea-life population of kind `reef` (fish schools, a grouper, an octopus, crabs, jellies, a shark further out), scaled by the area and spawned only near the camera (the LOD), saved with the terrain layer. (c) The Reef scene rebuilt as a terrain with a painted reef area (its `reefCoast` code deleted: FEAT-205). (d) The assistant can do it ("put a reef off the beach"). Test: paint a reef in the sea off the beach of a new terrain; it refuses on land; the fish appear when swimming there; cost before and after. (e) Added 2026-12-17: the reef's bed is mixed, not one coral surface: seagrass and other grass-like plants (turtle grass, eelgrass, sea whips), shells (cowries, conches, clams, scallops, urchins' tests), coral rubble, sponges and stones scattered by the reef's zones. The grass-like plants behave like the land's grass under wind, moved by the water instead: they lean and sway with the local current and the waves' to-and-fro (the sea's current and the surge, as render/seaLife.js does for its plants), not the fixed swell render/underseaDressing.js uses today (uSeaT only, no current). (f) Added 2026-12-17: levels of detail. Found today: render/seaLife.js's plants sit in 16 m chunks, culled per chunk and faded out past a distance, and the fish scale by the quality tier (FISH_TIERS); but render/underseaDressing.js (the Terrain editor's kelp, seagrass, seaweed and coral) has no distance limit nor LOD, only frustum culling and a cap of 12 000 instances, and is not scaled by the quality tier; and the land's grass (render/groundCover.js) is cut at a fixed range (COVER_RANGE: grass 40 m, flowers 45, mushrooms 30; shrinking over the last 15 %), one mesh per kind at every distance, not scaled by the quality tier, with nothing past its range. Wanted for both: near, full blades; middle, fewer and simpler blades; far, a card or the ground's own tint carrying the colour so the meadow or seagrass bed does not end at a line; the ranges and counts by the quality tier (more on a better GPU); the cost measured before and after.
- **FEAT-208** · done ([HM](../PLAN3.md#phase-hm--creatures-posed-through-their-rigs-not-code-creaturerigs): a beast's clip by keys plays by the stride's phase and replaces, is layered over or is added to the built-in move by its weight; the dragon's and the snakes' bodies skinned on a bone a ring, set from the trail; the dragon's wings (a bone a ray, the membrane skinned, a wingbeat clip by flapPhase) and legs (skinned, the IK on the bones) as bones, its clips by keys layered or added over the trail's spine in the Rig, the snake the same (dragonSiege draw calls 480 → 420–425); the kraken's arms chains of its rig file, their pull no more than its suckers hold (a grip track, sim/rigForces.js stepRigForces and answerBody, × e^(μθ) laid round her: the frigate taken as before, no arm torn off), drawn skinned on a bone a ring (its update 1.2–2.7 → 0.6–1.1 ms a frame); a foot-lock IK layer over the gait (the horse's slide 0.37 × v → 0.02–0.06 × v, the dog's 0.43 × v → 0.03–0.05 × v; the jointed legs were lifted on the way back). the cat's gait tuned in its rig file (its stride and paws' lift: its slide locked 0.6–1.1 × v → 0.02–0.08 × v); (c) begun: the apes and monkeys keyable over their solve (a clip by keys by the sim's phase, layered or added; 0 m off with none), the giant spider's legs a skeleton, skinned (within 0.55 µm; draws 9 → 6), the sea's octopus (52 bones, 2 draws, were 10; within 0.03 µm) and shark (12 bones down its spine, its tail's wave by its beat's phase, no more jumps; within 6.6 mm) skinned, keyable by species; the sea creatures, the kraken, the cetaceans, the apes, the monkeys and the spider as Rig items (reef draw calls 111 → 101 above, 92 → 81 near the bed). Then: the birds' hands a bone a ray (11 a wing, the primaries bent on the downstroke: `tipFlex`, 0 mm off with it at 0, up to 74 mm with it; a `wingbeat` clip by the beat's phase), the phoenix skinned (87 draws → 4, 0.00 µm off, a wingbeat clip, 🦴 Keys in its pane); the rays on bones in one skinned mesh (one draw as before, within 0.28 mm, no more phase jumps), the dolphins and the whales on a spine of 20 bones carrying the swim wave (dolphin within 7.2 mm, whale 63 mm at its pectorals; a whale 3 draws → 1; the nearest 3 dolphins skinned, the pod's rest instanced), the jellyfish and crabs kept instanced (many, one draw a kind, no bones to key); stand-ins in the Rig for the apes, monkeys, spider, shark, octopus, ray, dolphin and whale (Creatures (to key): their 🦴 Keys, a clip saved under the species played in the world; the spider's segments keyable, unchanged with none); the kraken's tight curls squeezed flat again in the skin's shader (no vertex > 1 mm off the old rings, was 0.72 % up to 1.5 m); the kraken's arms' points moved by the rig forces' chain (sim/rigForces.js chainPointStep, chainLengths: muscle to the goals, weight, drag, lengths; the same to 1e-6 m over the frigate's attack; her hull, rig and the bottom still kept off in sim/kraken.js); (d) the insects and small fish schools as painted regions, posed in the GPU (HM 16: the Terrain mode's 🦋 Swarm brush, models/swarmPaint.js, render/swarms.js: a region's kind, density and species mix kept in the terrain's layer, fish only in water, refused on land; laid out when the terrain builds, spawned in 16 m chunks within its reach of the eye and gone past 1.3 ×; one instanced draw a species, the flight, wingbeat and tail's wave in the vertex shader, each its own phase; out by the day's weather; the CPU only on a chunk's coming or going: 0.14–0.27 ms a frame, 6 draws near and none far, none before; their shapes a figure file since 2026-12-23, WP-E: creatures/animals/swarms/figure.glb, scripts/creatureFigures/makeSwarms.mjs). Left: an assistant tool for the swarms; fireflies; the kraken's shadow and the curl squeeze (leftover-plan 6)) · P0 · L — **Creatures posed through their rigs, not code**. Decided 2026-12-18 by the user, after the survey of how each creature is posed (every creature is posed by code each frame today; only humans play clips). (a) The dragon, the snake and the kraken get a skeleton that can be rigged: a skinned mesh with bones along the spine, neck, tail, legs, wings and arms, edited in the Rig workbench like the human and the beasts, instead of tube vertices rebuilt from a path each frame (render/dragon.js loft, render/animals.js poseSnake rings, render/kraken.js armGeometry). Their moves become rig clips and chains: a cyclic move (a wingbeat, a gait, a slither wave) keyed as a clip that plays locked to the sim's phase, not the clock (today's beast clips are sampled at world time, so a baked gait slides: fix it for all); what reacts to the world stays on top as IK and chains (feet on the ground or a wall, the spine along its path, the head at its target), with weights shown in the Rig. (b) The kraken's arms are rig chains driven by the rig's forces (FEAT-201, sim/rigForces.js; the reason forces were added to rigging): the grip on the ship, drag and weight come from the physics, not from the position-based arm sim in sim/kraken.js. (c) Every other creature (dogs, cats, beasts, apes and monkeys, birds, the spider, shark, octopus, rays, dolphins, whales, the phoenix) is posed the same way: its skeleton, its clips locked to the sim's phase, IK and forces on top, its numbers in its rig file's tuning (FEAT-206 R1). (d) Only the insects and small fish schools stay code-based: posed in the GPU (instanced, one phase each), and added with the Terrain editor as a population in a painted region (like the reef's sea life, FEAT-207 b): kind, density and species mix per region, spawned near the camera. Test: per creature, the rig's pose matches today's within a tolerance in a set of sim poses; a gait clip keeps the feet planted at any speed; the kraken holds a ship by forces; a painted insect or fish region spawns and despawns by distance; the cost before and after (draw calls and CPU per frame, the means of every frame).
- **FEAT-209** · open · P3 · M — **Small and thin parts at a coarse voxel size: the church's fire and torches**. Noted 2026-12-18 by the user from HI group 3 (ab8a7431), to look into later. (a) The church (buildings/church, made for h 0.4 on the Fantasy island) does not spread fire, in the old builder nor its file: lit at the wooden partition, 9 voxels burn and stay 9 for the whole burn; lit at the tower scaffold, 8 voxels (old) against 4 (file), because the scaffold poles are now their real 13 cm in 40 cm voxels. Find whether a timber church interior (partition, beams, pews, the scaffold, the hidden wood under the roof) should carry a fire at this voxel size and fix it at the cause (fuel shares in thin-part voxels, meshVoxels' thin-part rule, the fire sim's spread between partly filled voxels), not by fattening parts; compare with the default house's fix (HI 8b879c9d: curtains anchored, wood dried). (b) The torches: a torch of a few centimetres makes no voxel at 40 cm unless it sits on a line of voxel middles, so HI moved the church's torches from x ±0.95 to ±0.8 to keep test/inspectThings' torch test passing. Small parts (torches, candles, lamps, handles) should exist in the sim whatever their place: a minimum of one voxel for a tagged small part, or a point heat or light source carried by the layout point (the torches are `heater` points already). Test: the church lit at the partition and at the scaffold spreads as a timber interior should (a curve before and after); a torch moved by a few centimetres still lights and heats; the same at h 0.2.
- **FEAT-210** · open · P3 · M — **The Fantasy world loads slowly: 187 s to ready**. Noted 2026-12-18 by the user, to look into later. Measured at the HI merge (f0aabe43, headless GPU Chrome via ropes-work loadcheck, quality medium): ?scenario=fantasy took 187 s from navigation to `sceneReady()`, against 28 s for furnishedHouse and 48 s for rescueTeam in the same run. The user's guess, to check first: too many things loaded, and at too high a level of detail, for a world mostly seen from afar; and things only seen from inside (the houses' furniture, interiors, small props) loaded and built up front instead of when a house is entered. Measure before changing: the load broken down by phase (files fetched, voxels built, meshes built, shaders compiled; main.js `figuresStatus` and the `ms` timings sceneReady reports), by kind of object (houses, furniture, trees, creatures, ships) and by level of detail; the counts of objects, voxels, meshes and draw calls once ready. Then: build far things at their coarse level and refine as the camera comes near (FEAT-199's levels in the file); load a building's inside (layout parts with `when:'furnished'`, interiors) only when it is entered or the camera is inside it, and drop it again when left; spread the rest over frames after the first draw. Test: the Fantasy world ready in a fraction of the time (the target set after the breakdown), the frame at medium not worse, entering a house shows its furniture within a frame or two, and the sim's burning, collisions and paths unchanged for what is not drawn yet.

- **FEAT-1** (was TODO 53) · open · P1 · L — **The teaser as a build film** (requested 2026-12-11; planned in
  [docs/showcase/rescue-team-script.md](../../showcase/rescue-team-script.md) "The teaser, to be made"; the first teaser was
  taken out): the whole build-up at a quick pace like a LEGO or construction time-lapse — one agent from a single shape
  to a person, then the team, the terrain and the house step by step in the editor — and then highlights of the
    engine's best showcases (chosen by the user later). Needed first: starting an agent
  from a single shape; recording the editor's UI with the view (`record` takes the canvas only); the
  showcase highlights picked. A time-lapse speed per shot is in (2026-12-15): the recording's clock goes `speed`
  times as fast (`record { speed }` at a shot's start, `record { action: 'speed' }` for the next: cinema/recorder.js). A blueprint view of an agent and of an
  object is in (2026-12-15): `showAgent { view: blueprint }` (the film's blueprint style over the Rig's stage picture) and `setObjectView { view: blueprint }` (the Objects stage's Display mode; render/stage.js's per-view pass). Its look is judged against photoreal in
  [AAA-1 … AAA-8](AAA-plan.md#8-backlog-absorbed-from-the-todo).
- **FEAT-2** (was TODO 51) · open · P2 · M — **Parachutes on the one cloth, cable and air physics** (requested
  2026-12-10): the parachutes today are their own logic — a pilot's canopy after ejection (sim/ejection.js `chuteInput`
  and its phases, drawn by render/flights.js / render/pilotFigure.js), the signal flares' little chutes
  (sim/signalFlares.js `chuteDrag`) and the ordnance flares' (sim/ordnance.js: a drag) — check them and move them onto
  the shared engine: the canopy a cloth net of sim/lines.js (PLAN3 EG/EX/FG: like the sails, inflated by the air's
  pressure on each panel through `net.force`, opening from its pack by the airflow, breathing, collapsing in turbulence
  or when it hits something, tearing, holed by rounds, caught on a tree or a roof as cloth snags), its suspension lines
  and risers real lines of the same solver (cords; the harness on the body's capsules, steering by pulling the
  toggles), and the drag and lift from the canopy's shape in the air (sim/wind.js `windAt`, gusts, the air's density;
  the buoyancy and drag of the soft-body/air code of PLAN3 FF where it fits) rather than a fixed fall speed; the
  landing (the flare, the roll) and the canopy dragging its man in the wind on the ground, into water (sinking over
  him); a round chute, a ram-air square, a drogue and a cargo chute as kinds; level of detail like the sails (simulated
  near, a filled shape far).
- **FEAT-3** (was TODO 39) · in progress (2026-12-12: the clip from a video, in place; [local-3d-generation.md](../../engine/local-3d-generation.md)) · P2 · L — **Motion capture from video** (the user's question, 2026-12-05): load a
  video and turn the person in it into a clip for our rig, retargeted to the rig's skeleton (IK for the hands and feet,
  foot contacts locked to the ground, smoothing), and edited in the animation editor. **Chosen (2026-12-10):**
  integrate MediaPipe Pose Landmarker (Apache-2.0, in the browser: 33 landmarks in metres) and write the retargeting to
  our rig ourselves (Kalidokit, MIT but deprecated, only as a reference for the maths); not GVHMR (non-commercial
  licence) nor WHAM (needs the SMPL body model, non-commercial). Considered: TensorFlow.js MoveNet/BlazePose, offline
  4D-Humans/HMR 2.0. Architecture: [assistant-architecture.md](../../engine/assistant-architecture.md#motion-capture-from-video-feat-3-was-todo-39-integrate-mediapipe);
  the retargeting step is shared with the BVH import of [AAA plan A10](AAA-plan.md#4-the-roadmap).
- **FEAT-4** (was TODO 49) · in progress (2026-12-12: a photo to a textured model by TRELLIS.2 on the laptop's GPU, in 📦 Objects; the rig and the assistant's tool left: [local-3d-generation.md](../../engine/local-3d-generation.md)) · P3 · L — **The AI assistant makes 3D models** (requested 2026-12-06): through the MCP
  assistant (PLAN3 FM), make a 3D model from a text description or from a photo (or several), then rig it
  automatically (find its skeleton for a human, animal or vehicle, skin weights) and texture it (PBR materials from the
  material library or generated maps), and add it to the model library (PLAN2 L) and the scene — with the user
  reviewing each step (the mesh, the rig, the textures) before it is kept; local models where possible, the generated
  asset's licence and source recorded. **Chosen (2026-12-10):** an outside GPU service reached through the assistant's
  tools: TRELLIS.2 (Microsoft, MIT code and weights; image → mesh + PBR, and texturing a mesh from an image; run on this laptop (2026-12-12) through
  [trellis.cpp](https://github.com/pwilkin/trellis.cpp) (MIT, C++/GGML, Windows binaries for Vulkan: the AMD Radeon 780M; a
  resident `trellis-server`; q4 GGUF weights, 6.6 GB) — the reference needs Linux and a 24 GB NVIDIA GPU;
  UniRig (MIT; NVIDIA only: spconv, flash-attn, torch_scatter, no AMD or CPU route) is replaced by our own skeleton
  fitting and skin weights, a text-to-image model first for text (its licence to be checked); fallbacks
  TripoSR (MIT, ~6 GB) and InstantMesh (Apache-2.0); not Hunyuan3D (licence excludes the EU); Sculta/forma (GPL-3.0)
  only as a separate tool, never linked. Architecture:
  [assistant-architecture.md](../../engine/assistant-architecture.md#3d-models-from-a-photo-or-text-feat-4-was-todo-49-a-local-gpu-service);
  room for it in the tool table: src/editor/assistantTools.js.

## MCP and the editor

- **FEAT-5** · done ([FW](../PLAN3.md)) · P1 · M — **Library files like scenes**: agents, groups, objects and stories have their own files (`.agent.json`, `.group.json`, `.object.json`, `.story.json`), a File menu, the Open dialog with examples, and four MCP tools. Left: FEAT-54.
- **FEAT-6** · open · P2 · M — **The MCP test drive's gaps left after FT**
  ([FR](../PLAN3.md#phase-fr--the-mcp-test-drive-a-scene-a-person-and-a-team-built-by-an-ai-client-and-their-teaser),
  filled in [FT](../PLAN3.md#phase-ft--the-missing-mcp-tools-and-every-scripts-steps-and-events-through-mcp)): the Rig's
  backdrop as a tool; a garment's panels have no fabric of their own (one cloth per garment in sim/clothPattern.js); a
  clip's keys have no ease of their own (Catmull-Rom: keyClip's ease is hold keys); a group has no roles (an agent's
  role is his own: no tool sets it); the groom brushes on a dog's or an animal's coat (humans only: the creatures'
  groom space is the stand-in's); the material library is taken by objects, garments and the terrain through their
  nearest options (an object's material parameter, a cloth, a surface), not drawn with its own pattern and maps on them
  (buildMaterial makes it for a preview only); the face's spots are measured on the base head (a face far from it may
  need an offset). (A library edit's last writes lost when Chrome closes at once: [ENG-22](engine-plan.md#scene-files-saves-and-stability).)
- **FEAT-7** (was TODO 37's left) · open · P2 · M — **The assistant fits skeletons and keys clips**
  ([FM](../PLAN3.md#phase-fm--the-mcp-assistant-ollama-and-mcp-clients-in-the-editor)): rigging a model is not a tool
  ("rig this" sets an agent's kit, body, voice and opens him in the Rig); a clip's poses are keyed in the Rig (makeClip
  makes its copy or a blank clip); no camera moves by the model; no streamed replies.
- **FEAT-8** (was TODO 43's left) · open · P3 · S — **Annotations** ([FN](../PLAN3.md#phase-fn--annotations-notes-in-the-world-for-the-user-and-the-assistant)):
  a rig part's note is not drawn on the Rig's stage, a clip's or the film's moment not on their timelines (kept,
  listed, read by the assistant); the sketch is drawn on the pin's label, not as strokes in the world; no pins in Play.
- **FEAT-9** (was TODO 18's left) · open · P2 · M — **Example projects** ([EP](../PLAN3.md#phase-ep--example-projects-in-a-folder-opened-like-any-project)):
  a clip's imported audio stays a data URL inside the library (no sound files beside it); a project of several scenes
  is read and written but the editor has no way yet to add a second scene to one or switch between them (only
  `?project=<id>&scene=<id>`); the thumbnails are plans drawn from the scene (no rendered pictures); the game menu's own
  scene list (the player's) and the story editor's scene field still list the code's scenes; the films (intro, office
  raid, spell hall) and links with the code's own parameters (a camera, a beat, the wind) are still `?scenario=`.
- **FEAT-10** (was TODO 9's left) · open · P3 · M — **Films as data** ([DO](../PLAN3.md#phase-do--films-scripted-in-the-editor-the-film-pane-the-script-as-data)):
  much of the two films' working is still hooks (their setups, the fights, the rope work); the office raid compared
  with its code only to its upstairs beat (the rest by its own test).
- **FEAT-11** (was TODO 12's left) · open · P3 · S — **Film looks in the forms** ([EL](../PLAN3.md#phase-el--film-looks-drawn-styles-and-lens-effects)):
  a style's numbers in the forms (the presets are by name; the numbers only in the file).
- **FEAT-12** (was TODO 17's left) · open · P3 · M — **Voices** ([EN](../PLAN3.md#phase-en--a-voice-of-his-or-her-own)):
  the speech itself has no audio graph in the browser (no timbre filter, no 3D, no room: only its volume falls with the
  distance; a speech engine of our own, or recorded lines, would take it through the graph); panting, laughing and
  crying are made but nothing in the sim calls them (the walk's breathing apparatus breathes as before; laughter and
  tears want the story's moods); a voice field in the game menu itself (it is set from the Rig).
- **FEAT-13** · open · P3 · M — **Groups** ([CS](../PLAN3.md#phase-cs--groups-a-module-for-groups-of-agents)): Play
  reading the group's flocking weights; a pack's hunt; the herds' leader and a polygon home in Play; fish and apes on
  the stage; a Story action that spawns a group; members picked one by one.
- **FEAT-14** · open · P3 · M — **Objects** ([CT](../PLAN3.md#phase-ct--objects-a-module-for-designing-objects)): screened
  Poisson; the fingers' grip and the far figures for a carried object; normal and roughness maps of an imported
  model's textures; booleans' results remeshed; a Story spawn at a named place; the point-cloud mesh is speckled; the
  lathe keeps faint banding in its shading.
- **FEAT-15** · open · P3 · M — **The Rig and animation editing** ([CJ](../PLAN3.md#phase-cj--the-editors-top-bar-in-two-levels-the-rig-laid-out-as-edit-world),
  [CK](../PLAN3.md#phase-ck--the-rig-around-named-agents-the-panels-hit-zones), [CL](../PLAN3.md#phase-cl--editing-any-animation-in-the-rig-parkour-against-its-obstacles)):
  Play picking the Rig's agent (so your attachments come from the scene's loadout) and running the storyline on ▶ Play;
  dog and animal markings drawn; their own figures on the stage; Edit world on the one-dock layout; the animals'
  skeletons on the stage, the dragon's flow, the docked editors on undo, Bake of the weapon's and fingers' tracks.
- **FEAT-16** · open · P3 · M — **Sculpting** ([CM](../PLAN3.md#phase-cm--sculpting-agents-body-fur-and-cloth-in-the-rig)):
  a relaxed bind pose; a waiting state in sculpt mode; the woman's own face and pelvis (her head: DB); vessels
  editable; flesh for the stand-ins; the weather (phase 5) on the player's own figure, boat and frigate crews and
  drivers, mud colour per region, a beard of its own for the rime, a splash's spray and the puddles' own splashes
  drawn, the lean on the crowd's stand-ins. (The near bake off the main thread: [ENG-12](engine-plan.md#performance-and-culling).)
- **FEAT-17** · open · P3 · M — **The Terrain editor and take-over** ([CW](../PLAN3.md#phase-cw--the-terrain-editor-more-a-topographic-map-weather-areas-with-a-character-forests-grounds),
  [CN](../PLAN3.md#phase-cn--the-terrain-mode-on-scenes-built-in-code)): no glacier flow; the weather panel not on undo;
  what a generator placed following the ground; the land round a place and the sea. (The sea plants and lianas'
  look: AAA-12.)
- **FEAT-18** · open · P3 · L — **AI and tools** (old "Later") (raised into FEAT-152): a behaviour-tree editor and a debug view of AI
  decisions; an asset browser; visual scripting. (A navigation mesh: [ENG-18](engine-plan.md#solvers-and-physics-cores).)
- **FEAT-54** · open · P3 · M — **Library files, what FW left**: an object exported only with its files embedded (base64), not as a folder (a big imported model makes a big file); a project folder's library.json not split into per-item files, and the Open dialog's "Yours" tab shows only this browser's library; the Rig's animation-library export (clips and agents) still its own file with no kind of its own (Import… reads it); a .glb or other 3D model dropped on the Objects page not handled by the page drop (Import/Export only); a renamed imported object not renamed in the stories of the same file that name it by name (by id they follow).
- **FEAT-55** · done ([FY](../PLAN3.md#phase-fy--panes-hidden-and-folding-the-story-boards-menus-panes)) · P1 · M — **Panes hidden and reinstated, folding in every list and hierarchy; the Story board's menus and keys; the Groups pane's speed, camera and members by drag and drop** (the user, 2026-12-11). Left: FEAT-57, FEAT-58.
- **FEAT-56** · done ([FZ](../PLAN3.md)) · P1 · L — **Objects: view modes (wireframe, x-ray, normals, clay…); the boolean join that does not work; the operation previewed as a ghost placed and turned by the mouse; editing after a start shape or an import (an edit mode: vertices, edges, faces, extrude, bevel…); a material browser with rendered previews, the look shown on the object** (the user, 2026-12-11); and, added: textures in slots and uv (unwrap, a uv editor). Left: FEAT-59, FEAT-60.
- **FEAT-59** · partly done ([GE](../PLAN3.md#phase-ge--material-layers-and-the-objects-assistant-tools-objectlayers)) · P2 · L — **Objects, what FZ left**: material layers (a region's look as a stack: base + paint, rust, dirt, moss, decal, each a mask painted with the brush or procedural: cavity / edge wear, height, slope, noise; blend, opacity; on render/materialLibrary.js and render/pbr.js's layers; drawn in the stage and the world, the sim material apart); a look's pattern on the Objects' stage (drawn on the world's renderer and the browser's balls only: the stage is another WebGL context); edge bevels, a loop cut slid by the mouse, knife, bridge; the edge loop across sharp corners; the ghost scaled on one axis; tiling a slot of its own; a second uv set; separate metalness and roughness maps packed into one glTF image; a sphere's pole against another's leaving a few non-manifold sliver edges after a join (the user, 2026-12-11). Done in GE: the material layers (baked in the region's uv, drawn in the stage and the world, GLB / OBJ / .object.json), the pattern on the stage, edge bevels, the loop cut slid by the mouse, the knife, bridge, the edge loop across corners, the ghost on one axis, a slot's own tiling, roughness + metalness packed. Left: FEAT-110 … FEAT-113.
- **FEAT-60** · done ([GE](../PLAN3.md#phase-ge--material-layers-and-the-objects-assistant-tools-objectlayers)) · P2 · M — **The assistant's tools for the Objects** (FZ left them): setObjectView, editMesh (the edit mode's operations on a selection), previewBoolean (the tool's middle, turn, size; the result previewed), importTexture (a slot of a region), setMaterialLayers, unwrapUV; each previewed and one undo step, through the assistant's preview / apply / undo (a target of its own for an object's mesh: editor/assistantApi.js) (the user, 2026-12-11). Done in GE (editor/assistantObjects.js, with getObject; checked through an MCP client).
- **FEAT-110** · open · P3 · M — **Objects: a second uv set** ([GE](../PLAN3.md#phase-ge--material-layers-and-the-objects-assistant-tools-objectlayers)): a uv2 (a lightmap's, the layers' bake apart from a tiling texture's uv) carried by every mesh operation (design.js builders, meshEdit, csg, the sculpt's splits), written as TEXCOORD_1; not started.
- **FEAT-111** · open · P3 · S — **Objects: the sphere-pole slivers after a join** ([GE](../PLAN3.md#phase-ge--material-layers-and-the-objects-assistant-tools-objectlayers)): a sphere's pole against another's still leaves a few edges shared by three faces (under 0.5 %, FZ); not looked at in GE.
- **FEAT-112** · open · P3 · M — **Material layers, what GE left** ([GE](../PLAN3.md#phase-ge--material-layers-and-the-objects-assistant-tools-objectlayers)): a region's own normal, roughness and metalness maps are not mixed into the bake (its base colour map is); the pattern goes into the bake at 512² triplanar (blurrier than the world's hex-tiled pattern close up); the islands' seams can show a faint line in the baked normal; the painted mask is sampled at the texel (no brush texture or pressure); a decal's image only as a data URL, one per layer; no layer thumbnails of their masks; a bake while the brush paints is redone at 256² at each dab (one at a time; slow on a mesh of 100 000 faces); the region's layers are lost when the object is merged with another's region in a boolean (the tool's region gets none).
- **FEAT-113** · open · P3 · S — **Objects' edit tools, what GE left** ([GE](../PLAN3.md#phase-ge--material-layers-and-the-objects-assistant-tools-objectlayers)): edge bevels are one segment (no rounded profile), at widths under ~5 mm leave slivers, and were tested on boxes and cylinders (convex) only; the knife cuts along a straight line between two clicks (not a polyline) and its clicks and the loop cut's slide were checked through their calls (editOp, slidePreview), not by synthetic pointer events; a bridge zips two rims by distance (no twist control, no subdivisions between); the packing of separate roughness and metalness maps runs in the page only (node writes what it is given).
- **FEAT-130** · done ([GH](../PLAN3.md#phase-gh--the-tool-groups-trimmed-measured-in-a-models-tokens-picked-better-toolstrim)) · P3 · M — **The other big tool groups trimmed for small models** ([GG](../PLAN3.md#phase-gg--the-assistants-tools-in-continue-loaded-on-demand-and-trimmed-continuetools)): GG trimmed `objects` (3 100 → 2 500 tokens) and the shared arguments of `scripts` (7 200 → 6 350); `body` (4 600: designBody, editGarment, groomBrush, sculptFace each 650–830), `agents` (2 600) and `movie` (2 500) still have long descriptions and per-argument prose; the same rule (enums kept, defaults in brackets, no prose the schema already says), with their tests. GH: `body` 4 611 → 3 788, `agents` 2 595 → 2 117, `movie` 2 499 → 2 028, and every other group too (all 102: 29 460 → 26 228); the schemas checked equal before and after; a ceiling per group in test/assistantMcpLoad.test.js.
- **FEAT-131** · open · P3 · S — **Continue and tools loaded mid-chat** ([GG](../PLAN3.md#phase-gg--the-assistants-tools-in-continue-loaded-on-demand-and-trimmed-continuetools)): Continue lists an MCP server's tools only when it connects (core/context/mcp/MCPConnection.ts: `listTools` in `connectClient`, the notification handlers a TODO; the CLI's MCPService.ts the same), so `loadTools` is turned off for it (`--no-load`) and the groups are set in engine.yaml. When Continue handles `notifications/tools/list_changed` (or with a patch to it upstream), engine.yaml can start with `--tools look` and drop `--no-load`.
- **FEAT-132** · partly done ([GH](../PLAN3.md#phase-gh--the-tool-groups-trimmed-measured-in-a-models-tokens-picked-better-toolstrim)) · P3 · S — **Tool sizes in the model's own tokens** ([GG](../PLAN3.md#phase-gg--the-assistants-tools-in-continue-loaded-on-demand-and-trimmed-continuetools)): the sizes are the tools/list JSON at ~4 characters a token (one measure for every group); Qwen3 Coder's tokenizer and Continue's own wrapping of the tools (name, description, parameters: ~80 % of it) give other numbers. Ollama's `prompt_eval_count` on a request with and without a group would give the real cost. GH: scripts/toolTokens.mjs (and `mcp-server.mjs --sizes --ollama <model>`) does exactly that, tested against a mocked Ollama; the real numbers wait for a machine with Ollama (FEAT-160).
- **FEAT-133** · done ([GH](../PLAN3.md#phase-gh--the-tool-groups-trimmed-measured-in-a-models-tokens-picked-better-toolstrim)) · P3 · S — **The objects group's words, what they still catch** ([GG](../PLAN3.md#phase-gg--the-assistants-tools-in-continue-loaded-on-demand-and-trimmed-continuetools)): `bridge`, `layers`, `rust`, `textures` also pick `objects` in questions about a river's bridge, the map's layers or a rusty car in the world (a group too many, ~2 500 tokens); and "make the crate's lid thicker" with no mesh word picks only look + scene (`moreTools` then loads it). GH: a word the Objects share with the world counts only beside an object's word (the lid, the crate, the object…); the other groups' false friends fenced too (play the movie, open the door, a two-story house, face north, a coat of paint, was shot, a security camera…); 64 phrasings over every group, 0 wrong (the old words: 31 of 101 wrong).
- **FEAT-160** · open · P3 · S — **The tool groups counted by Qwen3 Coder** ([GH](../PLAN3.md#phase-gh--the-tool-groups-trimmed-measured-in-a-models-tokens-picked-better-toolstrim)): run `node scripts/toolTokens.mjs` where Ollama serves `qwen3-coder-agent`, put the numbers in docs/local-ai-continue.md's table (the column waiting for them) and, if chars/4 is far off, the ready-made `--tools` lines' sizes.
- **FEAT-161** · open · P3 · M — **The scripts group, the biggest left** ([GH](../PLAN3.md#phase-gh--the-tool-groups-trimmed-measured-in-a-models-tokens-picked-better-toolstrim)): 16 tools, ~6 350 tokens; its shared arguments (kind, id, story, the step ref, the condition grammar) are repeated in each tool's schema. Split it (scripts to read and play; script edits), or a shorter step ref; the behaviour and schemas otherwise the same.
- **FEAT-162** · open · P3 · S — **The group words in other languages** ([GH](../PLAN3.md#phase-gh--the-tool-groups-trimmed-measured-in-a-models-tokens-picked-better-toolstrim)): `pickToolGroups` knows English words only; a question in Dutch picks look + scene and leaves the rest to `moreTools`. Words per language, or the model itself asked once which groups it needs.

## Next to Blender: integrate for film, lead as a game engine

**The position (the user, 2026-12-12; [docs/positioning.md](../../positioning.md)).** For **film rendering** Blender is better placed (Cycles' path tracing, its
compositor, its video editor, motion tracking): we **integrate with it** rather than rebuild it — a scene, its shots
and its people go to Blender for the final render. As a **game engine and live world** we are better placed (a world
simulated while you build it, agents with skills and senses, stories, groups, seamless areas, an AI assistant that
edits everything with preview and undo, in a browser, scaled by the hardware): we **add the editing depth** a game
maker would otherwise go to Blender for, so building here is the next level and the round trip is optional.
Note: integrating needs Blender installed by the user (the agents still install nothing: AAA plan D7).

**Integrate with Blender (film)**
- **FEAT-140** · open · P2 · M — **A shot to Blender**: export a scene's shot (its film script's camera, its lens and
  moves, the people's animation baked, lights and the sun, the materials as Principled BSDF with their maps and layers
  baked, the terrain and water as meshes, smoke and fire as volumes where possible) as glTF plus a small Blender Python
  script that sets the scene up for Cycles (camera, frame range, world from the sky, render settings); a "Render in
  Blender…" item on the film pane. Round trip of single objects already works through glTF (FZ).
- **FEAT-141** · open · P3 · M — **Blender as a tool of the assistant**: the assistant drives a running Blender through
  an MCP bridge of its own (a Blender add-on, licence to check: Blender's add-ons are GPL, so a separate program, never
  linked into the engine) to render a shot, bake, or retopologise, and brings the result back.
- **FEAT-142** · open · P3 · S — **Imports from Blender's world**: .blend not read (glTF from Blender is the path);
  Alembic/USD caches for film-made animation brought in as clips — check what is worth it.

**Next to the specialist tools: D5 Render and Gaea** ([docs/positioning.md](../../positioning.md#next-to-the-specialist-tools-d5-render-lighting-and-gaea-terrain))
- **FEAT-163** · open · P2 · M — **A Gaea terrain in**: Terrain mode › *Import a height map…*: a heightmap (16-bit
  PNG, 32-bit EXR or .r32, RAW; its width in metres and height range) into a terrain's `params.heightmap`
  (models/terrainHeightmap.js) at the scene's voxel size; Gaea's masks (flow, deposits, rock, snow, grass) to the
  surface palette, its colour map to their tint; a tiled build as areas side by side; an assistant tool beside it.
  Gaea itself never shipped or needed (its files only; a "rebuild in Gaea" through its paid editions' command line later).
- **FEAT-164** · open · P3 · M — **A scene to D5 Render**: the scene or a shot as GLB that D5 imports (PBR materials,
  the camera, the sun's direction; fire, smoke and water baked to meshes or left out), sharing FEAT-140's exporter;
  the Blender LiveSync route documented. One way (no public D5 API found, 2026-12): nothing comes back.

**An object's physics: mapped to what moves it (2026-12-12)**
- **FEAT-165** · done ([HO](../PLAN3.md#phase-ho--the-motion-map-in-the-rig-motionmap), 2026-12-22: the parts' forces run — each part a damped spring in the wind's drag by its response, stiffness, damping and mass (`stepSway`); a rig file read into the map (`motionFromRig`, `motion.rigFile`; Save rig file does it); Auto-suggest and the Motion map block in Physics; painted weights on a mapped skin. Left: the Rig's handles drag a rig file's joints through Skeleton & IK, not back into `motion.rig`; soft and cloth models sway on a top bone, not on their solvers, in the Rig) · P1 · L — **The motion map** (2026-12-15: the `motion` field, part rules, faces,
  projects, painted vertex groups and weights, joint handles, and the soft/cloth model specs are in;
  the test scene `heliTreeFall` is in, with its example files). **An object's Physics says what it physically is, in one
  model per object, as a list of parts with forces on them. It replaces the separate `rig` and `wind`; both read
  into it. The models:
  - *rigid*: as now;
  - *plant*: trunk, branch, leaves, fruit, each bending, swaying and fluttering in the wind (wind response,
    stiffness, damping, mass); so far a sway with one wind response;
  - *quadruped* and *humanoid*: a skeleton fitted, its bones editable;
  - *soft*: a jelly, a sack, a balloon, through sim/softBodies.js;
  - *cloth*: hanging, through sim/hangingCloth.js.

  The first step is in (objects/motionMap.js): one `motion` field on the entry reads its `rig`, its `wind`
  and its parts' physics into it (`motion.model` rigid|plant|quadruped|humanoid|creature|soft|cloth,
  `motion.parts`, with `motion.rig`/`motion.wind` copied; the old fields are kept in step by
  `motionFields`, and `normalizeEntry` makes the field whole).   The parts are mapped by name with
  `suggestParts`/`fillPartsPhys` (its name, its physics, or the fitted rig's weights), and written by
  one place, `setPartPhys`. Mapping by a rule is in (`applyMotionRules`, `plantRules`):
  `by: 'colour'` (green is leaves, `objects/wind.js leafColour`), `by: 'height'` (a band of its
  height, `from`/`to` as shares; the part's `y`/`y0`/`y1` or a caller's `stats`), and
  `by: 'material'` (its material part); a mapped part keeps its phys unless the rule says `force`.
  `fillPartsPhys` takes the same rules as its fourth argument.
 `rigObject` and `setObjectWind` (objects/motionEdit.js) write the field,
  and the world reads the wind from it (models/imported.js `motionWindOf`, render/statue.js).
  Painted vertex groups and weights are in (`paintVertexGroup`, `paintWeight`, `paintedWeights` in
  motionMap.js: `motion.vertices` runs, `motion.weights` sparse overrides); picked faces are in
  (`assignFacesToPart`/`facesOfMotionPart` give faces to a part's piece, or to its part when it has no piece,
  and `normalizeMotion` reads a piece's phys); the soft and cloth models are in as part specs
  (`softSpecOf`/`clothSpecOf`, `setPartNetSpec`), read as `built.softs`/`built.cloths`; the skeleton's joints
  are in as handles (`jointHandles`, `setBonePos`, `moveJoint` write a dragged joint back to the rig and to
  `motion.rig`). The test scene `heliTreeFall` is in (scenes/heliTreeFall.js, examples/heliTreeFall/;
  test/heliTreeFall.test.js): a helicopter hovers over a big oak, its rotor wash moves the leaves and
  branches; a rocket takes its tail rotor, the machine spins, a man trips over the door edge into the
  crown — he sheds leaves, snaps branches (sim/trees.js `stepFallingThroughTrees`) and reaches the
  ground slower than a free fall; the steering pilot jumps out with a parachute (sim/ejection.js) and
  the wreck comes down by the helicopter's crash physics (blades shed, roll-over, tail rotor gone). Saved in the
  project is in: `scripts/devObjects.mjs writeObject` normalizes the entry, so `motion` is written
  to `entry.json` whole.

  Each part is mapped by the user: faces picked in Edit and assigned, a painted vertex group, or a rule (its
  colour, a band of its height, a material part). Auto-suggest fills it first: green as leaves, the fitted rig's
  weights. Its forces are set per part.

  The skeleton's joints are shown as handles on the object (as the Rig's rig/boneHandles.js) and dragged to fix a
  fit. Weights are painted where the fit is wrong. Saved in the entry (`motion`) and in the project
  (projectLibrary).
- **FEAT-166** · in progress · P1 · L — **A person from a picture** (2026-12-23: the fit, the photo's joints, the
  skin and the Rig's clips are in; the agent in the world is not). The shell (TRELLIS) gets the human skeleton
  (operator/rig.js BONES):
  - the joints come from the same photo (MediaPipe Pose Landmarker, as rig/videoMocap.js), lifted onto the mesh
    by its front view and the mesh's depth at each joint, with symmetry and the body's proportions as the
    fallback;
  - it is skinned by bone segments (as objects/rigFit.js does for four legs);
  - the agent's body is the object (as an animal's body is now), and the Rig's clips play on it.

  A start, to be fixed by hand (FEAT-165's handles and weights).

  *Done (2026-12-23):* rig kind `human` (objects/humanFit.js: `fitHuman`, `liftPhoto`, `humanWeights`, kept by
  `normalizeRig`; its joints are the FEAT-165 handles through `rigBoneList`). The photo's pose
  (objects/photoPose.js: MediaPipe on the still, its landmarks kept on the rig as `rig.photo`). 📦 Objects ›
  Import › *A full 3D model* keeps the cut-out picture in memory for that session only (never saved: the user's
  call, 2026-12-23: reimport, or rig from the 3D model). The person is rigged only when asked, by one path:
  Physics › *🧍 Rig as a person* (panel.js rigPerson; its label says which it will use) or the assistant's
  `objectMotion { rig: "person" }`: its joints from the photo's pose (MediaPipe from its CDN then, never by itself
  on import) when the model was made from one this session and a whole person is found there, else from its 3D
  model (WP-H, test/photoRig.test.js).
  *Prepare for the Rig › Human* fits one to any object, from its kept photo pose if it has one. The Rig shows it as
  a `rigged` stand-in (render/fittedPerson.js): 14 of the operator's clips (unarmed) play on it, retargeted bone by
  bone (each limb points where his does, keeping its own lengths). The assistant's `objectMotion { rig: "person" }`
  does the same. Checked: unit tests (test/humanFit.test.js); in Edge, the pirate fitted and walking, crouching
  and signalling on the Rig; the photo path on a render of the operator (MediaPipe found him; the lifted joints
  2–9 cm from his own bones, against 7–27 cm from the shape alone). The whole TRELLIS run is still to be checked,
  because the TRELLIS server was not running.
  *Left:* the agent in the world (an agent whose `looks` or body points at the object: render/people.js draws it in
  place of the sculpt, its clips driven by the game); a person's rigged .glb (writeRiggedGlb refuses one for now);
  the Rig's own saved/custom clips on it (only the built-in ones are retargeted); hand and finger bones, a twist on
  the forearm; a test of a person that does not face the camera; the button checked in a browser with a real
  TRELLIS model (MediaPipe on the cut-out right after the import; the 3D model's fit after a reload).
- **FEAT-167** · open · P2 · M — **Hair and fur from the shell**. A person's hair and an animal's coat are read
  from the object:
  - its scalp region is the texture's hair colour over the head's top and back, the length is guessed from how
    far the shell stands off the skull;
  - an animal's coat colours are its base, belly and stripe from the texture by region;
  - the result is a groom base (sim/groom.js) to brush further.

  Fur shells over a shell that already has its hair baked in are optional (the shell is shrunk under them).
- **FEAT-168** · open · P2 · S — **📦 Objects' tabs**. Model (start from nothing, a file or the library; combine;
  edit; sculpt: done, 2026-12-12), Look (Materials and Textures & UV in one), Physics (what holds it, its
  weight, the motion map), Import/Export, Place.
- **FEAT-169** · done ([HO](../PLAN3.md#phase-ho--the-motion-map-in-the-rig-motionmap), 2026-12-22: a mapped object — a plant, soft, cloth, a person's map, or one a rig file names — listed under Rigged objects; its rig file's skeleton (else one from its shape), its mesh skinned to it, its clips (still, the Rig's weather, breeze, strong wind, gale, a hit), the Rig's wind and its parts' forces edited on it and kept on its entry; the palm in a gale in Edge; 2026-12-23: the Rig's weather on a rig of pivots — the frigate's sails on her simulation's cloth drawn as the world's hanging cloth, her cords sagging by their load, her flags streaming, her yards trimmed to the wind (or braced by her brace clip), the baked canvas hidden meanwhile; the tank stands, nothing on it the wind moves — and on an animal: a camel walking into a gale (its tail streamed and lifted, ears back, head lowered, body leant in, its stride shortened), a dog's or an animal's fur in the Rig's wind; FEAT-181's palm → tank → frigate walk-through passes in node and Edge; 2026-12-23 (WP-A): the rain on her in the Rig — her canvas wet and heavier, darker and glossier where the rain falls on it by FEAT-197's trace maps (each sail darkened as a whole on a quality without them), her deck, hull, spars and cords darker and glossier as they wet, drying in the wind (render/rigShipWeather.js wetStep); her flags in the world down her apparent wind too; only plants mapped as plants (the forge, the beehive, the hand cart, the dung heap, the fence posts no more), a plant listed only by its motion map; browser check of the Rig's rain still to do. Not in it, follow-ups if wanted: rain on a mapped plant or an animal, a beast's mane in the wind (its hide's long hair stirs by time), the tank's antenna or tarp (it has none)) · P1 · M — **A mapped object in the Rig**. An object with a motion map (rigged, a plant,
  soft, cloth) is listed in the Rig's subject drop-down beside the agents, animals and vehicles. There:
  - its skeleton's handles, its weights and its parts' forces are edited;
  - its clips play (a quadruped's gaits, a person's clips);
  - the Rig's weather (rig/weatherPanel.js: wind, rain) acts on it on the stage: a palm in a gale, a camel walking
    into it.

**Editing depth (the game engine, the next level)**
- **FEAT-143** · done · P1 · L — **A modifier stack (non-destructive)**: an object's operations kept as a reorderable
  stack (mirror, array, bevel, boolean with a live tool object, subdivision, solidify, decimate, remesh, displace by a
  map, smooth, weld) applied on the fly, each toggled, edited or applied; saved in the object file; the assistant's
  editMesh able to add modifiers. (2026-12-23: objects/modifiers.js (the eleven kinds, the stack evaluated with a
  cache per step, applied, edited by actions) and objects/modifierPanel.js (Model › Modifiers: add, reorder, toggle,
  edit, apply, apply all); the stack kept in entry.design.modifiers, the result saved as object.glb (what the world, the
  collision and the LOD levels read) and the mesh under it as base.glb (library.js saveDesign base, loadDesign
  { base }); saved without a base the stack is baked in; the stage shows the result except in Edit, Sculpt, Materials,
  UV, Hair and Head; a boolean's tool object read again when its revision changes; editMesh op "modifier" (add, set,
  remove, move, toggle, apply, clear) and getObject lists the stack. Left: displace by a picked image (only the
  object's own texture now), a boolean tool moved by the gizmo, the result evaluated in a worker as a whole, the
  boolean on big meshes (csg.js recursion: subdivide after it). 2026-12-23 (WP-H): the stack's edits are steps of the Objects' own undo (panel.js recordStack; an add, a value, a toggle, a move, a removal undone and redone; an apply one step with its mesh: undo brings the mesh and the applied modifiers back together; the assistant's change with its mesh step) and the stage frames the base and the stack's result together (modifierPanel.js stackFraming: a long array stays on screen, framed again only when the result grows out of the view); test/modifiers.test.js.)
- **FEAT-144** · done ([GQ](../PLAN3.md#phase-gq--retopology-and-remeshing-retopo)) · P1 · L — **Retopology and remeshing**: voxel remesh and an automatic quad remesh of a sculpted or
  imported mesh (a field-aligned method written ourselves or a small permissive one vendored), with the detail baked
  back as a normal map; decimate with UVs kept; LOD levels generated for the quality tiers. (2026-12-16: all four, in
  Model › Shape › Remesh and the assistant's `remesh` and `quadRemesh`, in a worker. Left: a source normal map
  carried over, sharp edges kept on a voxel base, a pieces' remap undone with the mesh.)
- **FEAT-145** · open · P2 · L — **Sculpting to a higher level**: multiresolution (subdivision levels, sculpt at each),
  dynamic topology (detail added where the brush works), masks, face sets, more brushes (clay strips, snake hook,
  layer), alphas.
- **FEAT-146** · open · P2 · L — **Procedural modelling with nodes**: a node graph for objects (a geometry-nodes-like
  core: points, instances, curves, extrude, scatter on a surface, by attribute) usable for buildings, fences, rocks,
  vegetation and the terrain's placement; the assistant can build graphs.
- **FEAT-147** · open · P2 · M — **Texture painting**: paint colour, roughness, normal and a layer's mask on the object
  in the stage with brushes, stencils and projection; bake ambient occlusion, curvature and thickness for the layers'
  masks.
- **FEAT-148** · open · P2 · M — **Rigging depth**: weight painting on any mesh (not only the engine's bodies), bone
  constraints (IK, track to, copy rotation, limits), drivers and shape keys driven by bones; auto-rig for an imported
  creature beyond FEAT-4.
- **FEAT-149** · open · P2 · M — **Animation depth**: a graph editor (curves with handles, per-key ease — FEAT-6's left),
  a non-linear editor (clips layered, blended and mixed on tracks), the dope sheet across agents.
- **FEAT-150** · open · P3 · M — **Curves and text**: bezier and NURBS curves (paths, cables, pipes by a profile),
  text objects for signs.
- **FEAT-151** · open · P3 · M — **An asset browser across all libraries**: objects, materials, agents, groups,
  clips and scenes in one searchable browser with previews and tags, dragged into any module (the Open dialog's
  tabs, FW, grown into it).

## Next to Godot (and Jolt): close the gaps that stop someone shipping a game

**The position (the user, 2026-12-12; [docs/positioning.md](../../positioning.md)).** Godot is a general engine where you
build your systems yourself; we are a live-world engine with the systems built in. We do not compete as a general
engine (no 2D); we close the gaps that stop a game maker from shipping a game made here.

- **FEAT-152** · in progress · P1 · L — **Game logic you write yourself** (raises FEAT-18): visual scripting (events → conditions
  → actions on the world's events, agents, groups, objects, stories; a behaviour-tree editor and a debug view of the AI's
  decisions) and a sandboxed JavaScript API for game rules (a script per scene or object, hot-reloaded, with the
  assistant able to write and fix scripts); saved in the scene and the library files.
  *Status (2026-12-23):* **done — the engine and the assistant's half.** `scene.logic = { rules, scripts }`, saved
  with the scene file. **Rules** (src/logic/rules.js; the data a visual editor will edit): `on` a world event (matched
  as a story's, every n-th), the start, every s, after s, or when a condition becomes true; `if` the story's
  conditions (story.js holds: flags, counters, agent/group/object states, items, talks) plus `below` and `chance`;
  `do` say (with {counter} and {e.field}), set flags/counters, emit an event of our own, wait, if/then/else,
  enable/disable a rule, log, or any of the story's world actions; once, cooldown, enabled; checkRules says what is
  wrong. **Scripts** (src/logic/scriptHost.js): JavaScript per scene, or per object/agent/group (`target`, its
  `self`), with on/every/after/onStart/onFrame, the flags and counters the rules share, say/emit/act, a read-only
  `world`, a `store` kept across hot reloads; a changed script is reloaded while the game plays (handlers and timers
  new, store kept, onStart not run again). The sandbox is a guard, not a wall: strict mode, the page's names
  (window, document, fetch, localStorage, Function, timers…) hidden, eval/import()/constructor/prototype/__proto__
  refused; errors reported and a script stopped after 5 errors or 3 calls over 30 ms. **Played** by
  src/logic/logicRunner.js (main.js: with the story's hooks, each frame in Play; leaving Play starts it anew); the
  world actions through story/runner.js doAction (taken out of StoryRunner.frame, shared); `debug()` gives flags,
  counters, rule fires, scripts' state, trace, errors. **Assistant** (src/logic/logicTools.js, a `logic` tool group):
  listLogic, checkLogic, setLogicRule, deleteLogicRule, setLogicScript, deleteLogicScript — previewed, one undo step,
  refused with what is wrong so it can fix it. Tests: test/logic.test.js, test/logicTools.test.js.
  *WP-G (2026-12-23):* **the sandbox and the editor's pane done.** The scripts run in a **Web Worker with a time
  limit** (src/logic/scriptSandbox.js SandboxHost, src/logic/scriptHost.worker.js): one request per frame (the
  scripts when changed, the new events, dt, the clock, flags, counters, rules on/off, and the world's agents, groups,
  objects the scripts read by name), answered with the effects and what the scripts changed, taken in at the next
  frame (a script's effect one frame after a rule's). A request not answered in 1000 ms (LOGIC_LIMIT_MS: an endless
  loop in a load, a handler, a timer) ends that worker: the script that was running is stopped and reported ("did
  not finish in 1000 ms: an endless loop?"), a new worker takes the others on (their stores and started state kept,
  their timers anew), the stopped one stays stopped till its code changes. The editor never waits on a script. In
  node (and where there is no Worker) the scripts run in the page as before (makeScriptHost); a worker that cannot
  start falls back to the page, reported. **The Game logic pane** (src/editor/logicPanel.js, ⚙ Logic in the scene's
  tools, Edit world and Play): the rules in words with on/off, ✎ edit as JSON checked as typed (Save refused while it
  does not check), ✕, + Rule from a trigger; the scripts with their target, on/off, state (running, handlers,
  errors; stopped in red with why), ✎ a code editor checked as typed (Tab indents), name and target, ✕, + Script from
  an example; while playing: flags, counters, the rules' fires, errors and the trace, twice a second; each save one
  undo step of the scene. Tests: test/logicSandbox.test.js (a real worker_threads endless loop stopped),
  test/logicPanel.test.js. **To check in a browser:** the pane in Edit world and Play; a script with `for (;;) {}`
  stopped and shown in red while the game goes on.
  *WP-G follow-up (2026-12-23):* the time limit is **per scene** (`scene.logic.limitMs`, 50–10000, default 1000;
  rules.js logicLimit; the pane's "Time limit (ms)" field; the assistant's setLogicLimit; listLogic and debug() give
  it). **Rules as node graphs**: the pane shows each rule as a line of chips (When → If → Do) and edits it as a graph
  (src/logic/ruleGraph.js on a small reusable widget, src/ui/nodeGraph.js, DOM + SVG, no dependency): a trigger node,
  condition nodes (an `if` of `{ all: [...] }` one node each), action nodes, wired in a chain; a palette (Condition,
  Say, Set, Emit, Wait, World), wires made out-port → in-port and taken out with a click, nodes deleted (the wire
  through them kept) and dragged, each node's fields edited in place (trigger kind and value, a condition or an
  action as JSON or as kind + value). The graph is only a view: the rule stays the same JSON, the nodes' places in an
  optional `layout` written once a node is moved; a rule saved unchanged is the same JSON key for key. JSON stays
  as the "advanced" toggle. Tests: test/nodeGraph.test.js (the widget's model, the rule ⇄ graph round trip, the
  widget in fakeDom), test/logicPanel.test.js. **To check in a browser:** the graph in the pane (drag, wire, the
  palette, the field editors), a long rule scrolling in its box.
  **Left:** the behaviour-tree editor (on ui/nodeGraph.js) and the AI decisions' debug view; scripts on library
  objects (saved in their library files, not only the scene's).
- **FEAT-153** · open · P2 · M — **Packaging a game**: an installable web app (manifest, service worker, offline cache of
  the game's files), a game's own start screen and settings; then a desktop build (a wrapper around the page, chosen
  later).
- **FEAT-154** · open · P2 · L — **Multiplayer**: players in one world over WebRTC/WebSocket (a host, or a small relay
  server of the user's own), the simulation's authority and what is sent (inputs and events, not voxels), players'
  agents drawn; co-op first.
- **FEAT-155** · open · P2 · M — **A UI designer for game screens**: HUDs and menus built in the editor (panels, text,
  bars bound to a player's health, ammo, objectives; buttons bound to the logic of FEAT-152), themed.
- **FEAT-156** · open · P3 · M — **Rendering features a game maker expects**: real-time GI and baked lightmaps, GPU
  particles, a visual shader editor — through the [AAA plan](AAA-plan.md) (A4 GI probes, A15 WebGPU/TSL) where they fit.
- **FEAT-157** · open · P3 · M — **Our rigid bodies measured against Jolt**: bodies a frame, stacking, joints, vehicles,
  against Jolt (MIT, Godot's 3D physics) on the same scenes; if ours falls short, a WebAssembly build of Jolt vendored
  (D2) for the rigid bodies, the voxel world, fluids, heat and cloth staying ours.

## Showcases

- **FEAT-19** (was TODO 45's left) · open · P3 · S — **The catacomb altar** ([EW](../PLAN3.md#phase-ew--settling-dust-dust-sand-and-snow-on-things-blown-off-the-altar-under-the-dust)):
  the altar in the Fantasy world's own catacombs (a scene of its own now: the big world not touched); the map not a
  thing you can pick up and read.
- **FEAT-20** (was TODO 48's left) · open · P3 · S — **The cenote** ([EZ](../PLAN3.md#phase-ez--the-cenote-a-sinkhole-on-the-island-the-seas-water-in-it-a-flooded-passage-to-the-sea)):
  the squad AI does not take the passage by itself (an actor dives it; `pathTo` finds the way); no film of water
  flowing down the rock's own shape; one cenote's sun and passage in the floors' shader; the big worlds' islands have
  none yet.
- **FEAT-21** · open · P3 · M — **PLAN2 J's harbour** ([PLAN2 J](PLAN2.md#phase-j--the-harbour)): its moving equipment
  is not voxels, the hull does not sail, the gate and the rail spur are not served.
- **FEAT-22** · open · P3 · S — **PLAN1's leftovers** ([PLAN1](PLAN1.md)): the command post's guns off the map; the
  SUV's jointed arms follow the reduced ride model, no steering in it. (The plate armour and the wall's night look:
  AAA-21.)

## Behaviour

- **FEAT-23** (was TODO 19's left) · done ([GD](../PLAN3.md#phase-gd--a-tear-that-widens-sailtears)) · P1 · M — **A sail's tear that widens** (the user, 2026-12-10;
  [FG](../PLAN3.md#phase-fg--the-sails-on-the-one-line-solver)): a hole or a slit in a sail (and any loaded cloth) grows
  under the wind's load and the canvas's own weight, thread by thread from its ends, until the sail rips right across
  and blows out, faster in a gale and in wet or weakened cloth, stopped by a seam, a reef band or the bolt rope; the
  men's blades cut sails. Left: FEAT-100, FEAT-101, FEAT-102.
- **FEAT-100** · open · P2 · M — **A sail's net finer on the better tiers** ([GD](../PLAN3.md#phase-gd--a-tear-that-widens-sailtears); FG's left):
  the net is 8 × 8 on every tier (vehicles/ship/sails.js `SAIL.n` is fixed through the file, its renderer's `resampleSail`
  and the tests' point numbers), so a tear runs in 2 m cells and jumps a cell at a time; a front part way across a
  cell (`tearProgress`) is not drawn; its seams (a seam every ~0.6 m) are a slowing of the tear across its cloths,
  not seams of their own.
- **FEAT-101** · open · P3 · M — **Every boat's sails and flags as nets** ([GD](../PLAN3.md#phase-gd--a-tear-that-widens-sailtears); FG's left): the other
  boats' sails (boatKinds) and the ships' flags are not nets of the solver (they do not hole, slit or tear);
  FEAT-2's parachute is to be one.
- **FEAT-102** · open · P3 · S — **What a blown-out sail and a torn garment still lack** ([GD](../PLAN3.md#phase-gd--a-tear-that-widens-sailtears)):
  a sail split across stays joined at its leeches by its bolt ropes (they hold: nothing parts them, so its halves
  never blow away; the rags flog in place); no sound of canvas splitting; no flame on a burning net (FG's left); a
  garment's pattern seams are not stops (`seamCloth` takes a mesh's threads; clothDrape does not give them); nothing
  loads a worn garment enough to tear it in play (a snag, a grip).
- **FEAT-24** (was TODO 50's left) · open · P2 · M — **Clothes that move with the jiggle**
  ([FH](../PLAN3.md#phase-fh--a-humans-body-designed-skeleton-muscle-fat-posture-fat-and-muscle-that-jiggle)): clothes by
  patterns do not move with the jiggle under them; the lumps are springs, not a soft skin (no flesh pressed by a belt or
  a chair).
- **FEAT-25** (was TODO 50's left) · open · P3 · M — **The designed body, further** (FH): the anatomy and the ragdoll
  take no posture or asymmetry; legs are the same length on both sides; `tense` comes from strikes and hosts, not yet
  from effort; swimming and the cold do not yet read his fat. (The far crowd's one silhouette and the muscle view: AAA-19.)
- **FEAT-26** (was TODO 31's left) · open · P2 · L — **Voxel water with a velocity**
  ([FL](../PLAN3.md#phase-fl--water-with-weight-and-force-flow-that-pushes-containers-that-fill-wheels-a-sluice-a-hose)):
  the voxel water itself still has no velocity (a pond's voxels push nothing, a breach floods cellularly); the sheet is
  2.5-D (a beam over it is its floor); no turbine, and a wheel's work drives nothing; a parked car is shoved, not
  floated off; pressure on a dam's or a hull's voxels not counted; containers are furniture bodies (no voxel tubs, their
  hollow's lift not counted).
- **FEAT-27** (was TODO 46's left) · open · P2 · M — **The AI using wall moves** ([FB](../PLAN3.md#phase-fb--martial-arts-in-the-skill-tree-the-parkour-wall-moves)):
  the wall run, flip, tic-tac and cat leap are not links of the squads' route grid (a course's runners and you only); a
  straight wall only; hands and feet posed, not solved onto the wall.
- **FEAT-28** (was TODO 22 and 34's left) · open · P3 · M — **Close combat and martial arts**
  ([ES](../PLAN3.md#phase-es--close-combat-beyond-the-blow-disarms-kicks-takedowns-counters), FB): the clips keyed by hand
  (the two men's hands not solved onto each other; no feet solved through a spin, no defender clips of their own); your
  own moves only the arm's swing in first person; a man goes for a loose weapon only at his feet; the tackler put on top
  of the man he drives down, not flung with him; chokes and other joint locks; a chain's blows one result; the aú moves
  only a fight pair's man and you; no forms as solo sequences.
- **FEAT-29** (was TODO 25's left) · open · P3 · M — **What an agent carries and wears** ([EV](../PLAN3.md#phase-ev--what-an-agent-carries-and-wears-the-agent-tabs-kit)):
  the hand weapons fight with the sword's two clips (no axe, mace or halberd moves of their own); the shield's block a
  chance, not a body that swings to meet a blow; barefoot and sandals do not take off a sculpted soldier's boots;
  tattoos project flat on the average man's spots; a pickaxe or a shovel does not dig yet; the mantle is the baked drape.
- **FEAT-30** (was TODO 19's left) · open · P3 · M — **Cloth cut, torn and drawn aside, further**
  ([EX](../PLAN3.md#phase-ex--cloth-cut-torn-and-drawn-aside-curtains-a-tent-stalls-banners-the-clothes-on-the-one-solver)):
  your arm drawn drawing a curtain aside in first person; dogs and animals draw nothing aside; a driver does not slow
  for cloth; a man cutting his way through a sail; fists and kicks on cloth; arrows and thrown blades through it; a
  tree's branches as snags; the men do not grab and haul; a worn garment snagging; a garment ripped by a pull (cut
  only), a piece cut off it falling; rain wetting hanging cloth; the cloth without voxels (tent, awning, flag,
  tarpaulin) does not burn.
- **FEAT-31** (was TODO 20's left) · open · P3 · M — **Chains and cables in use** ([EG](../PLAN3.md#phase-eg--one-line-simulation-ropes-cables-chains-and-cloth)):
  the clank and rattle (a sound by its links' speed); a wire rope's kink kept (its `kinkR` is there, not used); the uses
  (an anchor's cable, a gate's chain, a crane's, a well, fetters, a flail, a dog's chain, the hawse); the cranes', the
  hoist's and the tow cables. With the rappel ropes (EG): a pull-through (a doubled rope) for the team; the coil drawn on
  his pack is the old one.
- **FEAT-32** (was TODO 21's left) · open · P3 · S — **Mirrors** ([EQ](../PLAN3.md#phase-eq--the-cars-mirrors-and-reflections-by-distance)): a bike's handlebar mirrors, the tank's and
  the rocket truck's (their own meshes); the city's far traffic keeps its boxes (render/carBodies.js); an AI driver does
  not glance at his before turning; the glass in a fallen housing does not break when it lands; a blow by an agent
  (ai/melee.js) does not aim at mirrors. (The reflections themselves: AAA-14.)
- **FEAT-33** (was TODO 23's left) · open · P3 · S — **The pass-through spell** ([ER](../PLAN3.md#phase-er--the-pass-through-spell-a-wall-made-fluid)):
  no refraction of what is behind the slab; no splash of the wall's stuff off a fast entry; everyone passes (the caster
  cannot choose whom he lets through); no wake drawn inside the slab; dogs and animals not slowed; a man standing on a
  cast floor simply falls (no sinking); no "less well" for metal (it refuses outright); a door's leaf still drawn over a
  fluid door; magic sensing is the dispel only; a thing thrown and still in it when it sets is simply set in the wall.
- **FEAT-34** (DF's left) · open · P3 · M — **Spells, bodies, senses** ([DF](../PLAN3.md#phase-df--spells-aimed-and-unseen-what-can-happen-to-a-body-the-senses-dulled)):
  the char not seen on the soldier's uniform in the browser; a runner's flames left behind him; a severed part a simple
  limb (not the figure's mesh cut); crushed by bones, not dented; the dust cloud not drawn of its own; no shimmer of your
  own; the unseen on the low tiers hidden still, seen running; the AI does not shield its eyes or put goggles on; a blind
  eye is not a sense yet (sim/senses.js: the blind side's field of view; was TODO 26's left).
- **FEAT-35** (DC's left) · open · P3 · M — **Forces, damage and destruction** ([DC](../PLAN3.md#phase-dc--forces-damage-and-destruction-action-and-reaction-fragments-that-hit-walls-that-fall-tanks-that-crush)):
  the AI figure does not show the shoulder's kick; tracked fragments not drawn and the statistical ones not on the
  player or animals; a collapse looks at a 4 m window; a sagging span not drawn bending; the tank crushes by rule (no
  contact forces), not boats or tanks; the building to drive through on the tank field (the armour range has one: DV);
  on the 1 m grid the house is coarse (its 0.15 m slab a 1 m step), timber does not splinter as its own pieces. (The
  crater's 3 s frame: ENG-11.)
- **FEAT-36** (was TODO 15's left) · open · P3 · S — **Divers and falling into water** ([EO](../PLAN3.md#phase-eo--breath-bubbles-that-give-a-diver-away), DU):
  the squads' men see a diver by his patch but neither go to the bank nor fire into it as a guard does; a round into
  the water stops at the surface, not reaching him; a guard team's man in contact may wade in after him; wet clothes
  hanging heavy (only `m.gearWet`); a squad's man falling off a deck other than by a throw.
- **FEAT-37** · open · P3 · M — **Water on the land and the sea** ([CX](../PLAN3.md#phase-cx--water-on-the-land-and-the-sea-by-its-floor-run-off-mudflows-evaporation-floods-waves-tides)):
  the sheet and the ponds' voxels two models joined at the bank (a pond rises a voxel layer at a time); evaporation not
  into the air's humidity; no landslides or bank undercutting; one shore wave of the peak period (no sets, rips, drift
  or set-up); the tide's range the scene's.
- **FEAT-38** (was TODO 27, 28, 30's left) · open · P3 · M — **Insects, the dragon, soft bodies**
  ([FC](../PLAN3.md#phase-fc--insects-bees-from-the-hive-to-the-flowers-flies-round-the-herds-the-dung-and-the-dead),
  [FA](../PLAN3.md#phase-fa--the-dragon-breaks-walls-a-charge-a-tail-sweep-its-fire),
  [FF](../PLAN3.md#phase-ff--soft-bodies-balloons-a-ball-jelly-a-water-bed-sandbags-fat-that-jiggles)). *Insects*: no
  other insects (butterflies, midges, wasps, mosquitoes at dusk); smoke does not calm a hive; a hive is not hurt by fire
  or a blow; a sting is a hit like a hailstone's to you and a flinch to an agent (no swelling or allergy); flies follow
  a galloping horse slowly; bees do not drink at water or swarm. *The dragon*: timber burns at its real pace (the
  hoarding falls over tens of minutes); no run-up of its own when hunting; no downward tail blow on a roof; its stance
  for a sweep often takes two tries; a timber wall is burnt, never rammed; the fire's cracks not drawn on the stone; the
  castle's towers and gatehouse stay fixed. *Soft bodies*: strings pass through each other; no self-collision of a skin;
  rigid bodies met as spheres; the water bed's water does not run out into the world; the burst's sound not played; no
  children at the fair.
- **FEAT-39** (was TODO 35 and 40's left) · open · P3 · M — **The animals' moods and lives** ([FE](../PLAN3.md#phase-fe--the-animals-days-years-and-moods)):
  the ears and tails of the hoofed beasts, the fox and the small animals by mood; no real eyelids or lips (the eyes
  scaled, the teeth shown); the fur rises on the back and tail only; no growl or purr sounds; drinking at water and
  gathering at a place; no bear or hedgehog yet (their rows are in the table); the birds' migration is a disappearance
  (no flocks leaving), no nests, eggs or the young of birds and wolves; the young are smaller copies (no fawn's spots);
  a fixed clock keeps only the deep of sleep; the coat's colour change is one tint for all (no white winter coat of a
  stoat or a hare).
- **FEAT-40** (was TODO 36 and 44's left) · open · P3 · S — **Tyres and settled dust**
  ([EU](../PLAN3.md#phase-eu--tyres-squashed-holed-flat-on-the-rim), [EW](../PLAN3.md#phase-ew--settling-dust-dust-sand-and-snow-on-things-blown-off-the-altar-under-the-dust)).
  *Tyres*: a truck's twin and further wheels, the tyre's own folds and shadow, its sounds, a wheel changed by the road.
  *Dust*: patches only over the voxels' tops (a mesh object's own tops take the baked cover only; no patch on a slope or
  a vehicle); sand as a kind of its own on a beach's props not placed; no live snow patch on a mesh; a passing body
  stirs it only by its feet; no wet dust turning to mud.
- **FEAT-41** · open · P3 · S — **Riders, climbers, the weapons' AI** ([CQ](../PLAN3.md#phase-cq--riders-on-their-bikes-the-bikes-look-the-kit-on-a-bent-back),
  [DP](../PLAN3.md#phase-dp--climbing-that-moves-like-a-climber-technique-the-planned-route-the-crags-rock),
  [CV](../PLAN3.md#phase-cv--weapons-as-things-attachments-the-sniper-first-or-third-person-a-follow-camera)). *Riders*:
  getting off for you; hanging off in a bend; the head up over the bars; your own figure's body. *Climbing*: your own
  climb (player/climb.js, E at the top) still tops out the old way; the stand-in figures (before the sculpt is in) are
  not posed on the rock; the rest as DP lists. *Weapons*: the AI's grenadiers on the launcher and its tactical reloads;
  the ghillie suit drawn and its camo by the green; a range card; the AI's long shots bent by drop and wind.
- **FEAT-42** · open · P3 · S — **Smaller behaviour leftovers**: buildings do not visibly rock in a quake (CZ); the
  glass shard as a knife for you ("you cannot yet use it as a knife", item 8's note; DS lists the shard as a knife:
  check before building); the kraken's snatched men their own ragdolls and a shove still a knock-back (EK).
- **FEAT-43** · open · P3 · L — **The game layer** (old "Later"): gamepad vibration, an analogue helm and train cab;
  the editor, HUD and agents' lines translated; colour-blind palettes for the world; multiplayer; mobile tuning
  (consoles are out of reach for a browser app). (Saves: [ENG-21](engine-plan.md#scene-files-saves-and-stability).)
- **FEAT-44** · open · P2 · M — **Audio** (old "Later"): recorded samples beside the synthesised sounds (no sample loader
  yet); sound muffled through walls and doors, mixing groups, a better 3D model; room acoustics (echo and reverb from a
  space's size and contents; listed "in progress" in the old list, no branch named).
- **FEAT-57** · done ([GA](../PLAN3.md#phase-ga--panes-resized-and-moved-the-boards-zoom-members-moved-the-groups-first-pick-panes2)) · P3 · M — **Panes and folding, the rest**: panes resized (their inner edge, kept
  in bounds, the view its minimum) and moved (to another edge, floating, tabbed together, stacked), remembered,
  Reset layout. Left: FEAT-70.
- **FEAT-58** · done ([GA](../PLAN3.md#phase-ga--panes-resized-and-moved-the-boards-zoom-members-moved-the-groups-first-pick-panes2)) · P3 · S — **The board's menus elsewhere and the Groups' stage**: the context menu in
  the outliner and the Groups' members; the board's zoom, pan, box-select and minimap; members moved on the stage
  (two change places); the first pick measured, the figures made a few a frame. Left: FEAT-70, FEAT-71.
- **FEAT-70** · open · P3 · S — **Panes, folding and menus, what GA left** ([GA](../PLAN3.md#phase-ga--panes-resized-and-moved-the-boards-zoom-members-moved-the-groups-first-pick-panes2); FY's left folding too): panes
  stacked on one edge share it equally (no divider between them to drag); a floating pane does not snap; the
  Objects' stage strip (objects/stage.js) follows the side docks but not a pane docked at the bottom
  (`bottom: var(--dockB, 8px)` there, as the Rig's and Groups' have); the Story's side panel cannot go to the
  bottom (a flex row); panes are moved by the mouse or the ⠿'s menu only (no keys); the outliner's menu has no
  Hide / show (an object is voxels in the sim: hiding it means the builder leaving it out, editor-only); the film
  pane has no context menu yet; the film pane's own sections fold but are not a ui/tree.js tree; the model library
  overlay's categories (editor/modelLibraryUi.js) and the conversation editor's tree do not fold; the outliner's
  groups do not list an agent group's members (they are not scene objects); the keys in folding headings are
  Enter / ← / → only (no ↑ ↓ between headings).
- **FEAT-71** · open · P3 · M — **The Groups' stage: its programs ahead, its cost, members' own places** ([GA](../PLAN3.md#phase-ga--panes-resized-and-moved-the-boards-zoom-members-moved-the-groups-first-pick-panes2)): a
  group's first pick costs the stage's shader programs compiled the first time (the editor stage is its own WebGL
  context; 0.2 s with Chrome's program cache warm, ~5 s half warm, 60–75 s on an empty profile in headless Chrome);
  the background compile (render/asyncCompile.js) moved that stop instead of shortening it (opt-in,
  `?groupsAsync=1`): the programs compiled ahead for real need the stage and the world's view to share programs
  or a cache warmed at the editor's start. The starlings drawn cost ~50–60 ms a frame (their feathered birds'
  matrices: updateMatrixWorld). No formation keeps a member's own offset (a member moved on the stage changes
  places with another).
- **FEAT-53** · open · P3 · M — **The 2026-11-23 requests' leftovers**, each under its phase's *What's left* (the old
  list gave only the pointers): faces ([BV](../PLAN3.md#phase-bv--faces-that-move): lips by sound, wrinkles, beards),
  clouds ([BW](../PLAN3.md#phase-bw--clouds-with-shading)), shores ([BX](../PLAN3.md#phase-bx--shores-sand-banks-the-swash-and-dunes)),
  apes and fish ([BY](../PLAN3.md#phase-by--water-shy-animals-apes-schools-of-fish)), scent
  ([BZ](../PLAN3.md#phase-bz--the-dogs-scent-what-fades-it)), window entry and flares
  ([CA](../PLAN3.md#phase-ca--soldiers-in-through-the-windows-a-blocked-way-laser-marks-flares)), mirrors and glass
  ([CB](../PLAN3.md#phase-cb--senses-mirrors-glass-and-the-light)), cameras ([CC](../PLAN3.md#phase-cc--security-cameras-and-their-power)),
  creak ([CD](../PLAN3.md#phase-cd--wooden-floors-creak)), the winter car ([CE](../PLAN3.md#phase-ce--exhaust-the-car-in-winter-shaped-car-bodies)),
  the office film ([CG](../PLAN3.md#phase-cg--the-office-raid-the-second-demo-film)), the road and wind
  ([CH](../PLAN3.md#phase-ch--the-road-under-the-wheels-the-weather-and-the-wind-on-a-car)), the night's light
  ([CI](../PLAN3.md#phase-ci--the-nights-light-and-the-fixes-after-the-seventh-browser-check)). To be read and sorted into
  the three plans' items at the next tidy-up.

**Crews, fleets and machine fleets as groups** (requested 2026-12-16 with ENG-130–137: crew.js, battle.js,
tactics.js, frigatePilot.js, subCrew.js, the terminal's dispatcher and the voyage crew ashore as group files using
the groups mechanism, ai/groups.js and friends; ai/crewSkills.js already assigns ship and gun posts). Group files:
frigate-crew, gun-crew, frigate-fleet, terminal-fleet.

- **FEAT-190** · done ([GO](../PLAN3.md#phase-go--crews-as-groups-stations-on-a-moving-object-orders-as-data-members-working-a-machine-crewgroups)) · P1 · S — **Stations on a moving object**: a vehicle or object names stations in its own frame (its
  layout or rig pivots); a formation slot can be a station; members kept there while she heels.
- **FEAT-191** · done ([GO](../PLAN3.md#phase-go--crews-as-groups-stations-on-a-moving-object-orders-as-data-members-working-a-machine-crewgroups)) · P1 · M — **Orders as data**: { when, claim { role, n, near }, do: steps, drives { control, rate per
  man } } with priority and preemption (the fire party takes men off the sheets); replaces crew.js's task classes, the gun
  drill, the carpenter.
- **FEAT-192** · done ([GO](../PLAN3.md#phase-go--crews-as-groups-stations-on-a-moving-object-orders-as-data-members-working-a-machine-crewgroups)) · P1 · M — **Members operating a machine**: a clip's acts drive the object's rig pivots and controls
  (braces, capstan, the gun's drill; then crane axes, a turret). Test: a gun crew from a group file runs its drill, slower
  with a man down.
- **FEAT-193** · open · P2 · M — **Groups of groups and fleets**: a member can be a group or a vehicle with its crew; orders
  flow captain → officers → sub-groups; a vessel strategy set in strategy.js from battle.js and tactics.js. Test: two
  fleets in line, one breaks on morale, the other boards.
- **FEAT-194** · open · P2 · M — **A dispatch behaviour**: a job queue, assignment, reservations and locks for machine
  fleets (the terminal's cranes and carriers; later the shipyard, the railway). Test: the terminal fleet from its file
  completes a call with today's move count.
- **FEAT-195** · open · P3 · S — **A day plan**: timed task behaviours (the voyage crew ashore, the ships' watches).
- **FEAT-196** · open · P3 · S — **Paths on a moving deck**: crewNav, aloftRoute and the sub's ladders as group pathing
  in the vessel's frame.

- **FEAT-197** · open · P3 · M — **A big mudflow as a force, and a tornado that uproots a tree** ([CX](../PLAN3.md#phase-cx--water-on-the-land-and-the-sea-by-its-floor-run-off-mudflows-evaporation-floods-waves-tides),
  [CZ](../PLAN3.md#phase-cz--natures-forces-earthquakes-tsunamis-tornadoes-and-dust-devils-meteors-and-comets)):
  a big mud stream should be treated almost as a tsunami: its flow's speed and pressure act as a force
  on parked cars, loose objects, trees and agents, and drag them along; a tree caught in it is ripped
  out of the ground (today the sheet's current pushes people, loose bodies and cars by water drag only,
  and trees are voxels it runs past). A tornado rips a tree out of the ground at a wind speed past what
  the tree holds, while its leaves and branches come off before that (today the tornado tears the tree
  apart piece by piece, past `TORNADO.cap`, and never uproots it whole).

## Known bugs

From the browser checks (the last, 2026-12-10, [FP](../PLAN3.md#phase-fp--the-backlog-verified); captures in
%TEMP%\claude\backlogVerify-work\shots). Look-only bugs are in the [AAA plan's backlog](AAA-plan.md#8-backlog-absorbed-from-the-todo).

- **FEAT-45** · done ([GB](../PLAN3.md)) · P1 · M — **A scene with people rebuilt by an edit draws its voxel cubes for 10–30 s**: placing a
  group in `dunes` (Groups › Place, or any edit that rebuilds the world while figures load) showed the beach as stepped
  terraces (`C-grp-placed.png`, `J-dunes-group-edit.png`): the world surface meshes the whole new world again (569
  chunks on 2 mesh workers, `ready` false) in the frame's budget beside the figures' loading, and the cubes stand in
  till then (a plain rebuild without people: whole in a few seconds). Keep the last world's chunk meshes where a
  chunk's voxels hash the same (render/worldSurface.js `chunkHash`), or mesh a rebuilt world as at a load. (The same
  shows in the MCP test drive's screenshots before `wait { ready }`.) Done (GB): a place built again by an edit keeps its surface's meshes where its voxels are the same
  (render/worldSurface.js `carry`), no cubes; the forests no longer re-rolled by an object placed (voxelizer.js `seedAt`). Left: ENG-80,
  ENG-81, ENG-82.
- **FEAT-46** · open · P2 · M — **A harbour's water is the open sea's**: in the harbour village the walk's start
  (`tavernInside`'s, 1 m from the quay's edge, 0.6 m over the water) is in the overtopping waves' surge ("A wave breaks
  over you!" on the street): the waves are the weather's open-sea spectrum everywhere, with no shelter behind a
  breakwater or in a harbour (sim/waveSpray.js `seaWaves`; a fetch or a shelter factor by where the water is open to).
  (A void under the village's ground at the world's west edge taken for the sea is fixed: FP.)
- **FEAT-47** · open · P2 · S — **The sea battle at its own speed**: the opening view frames the two frigates a mile
  apart, specks on the horizon, for minutes (follow: 'ships' keeps both in the frame). At ×40 they sailed 3.9 km east
  side by side (350 m apart) in 25 minutes of the scene, past the ocean's 2 km extent; there the ship 78 m from a placed
  camera was not drawn (`I-sb-near0.png`, `I-sb-near1.png`; at 12 minutes, 1.3 km out, both drawn whole:
  `K-k-near0-ff.png`). Not traced: the drawing's culling or the ocean's extent past 2 km.
- **FEAT-48** · open · P2 · S — **winterPass: the road on the hill is stepped paving, not a ramp**
  ([CP](../PLAN3.md#phase-cp--the-winter-look-and-what-the-wind-carries)). Seen again 2026-12-10 (FP, `wp-redcar*.png`):
  0.25 m steps up the hill, the cars riding them. The cause: the terrain's `paving` lays concrete voxels, and
  render/worldSurface.js `FIELD` (the ground whose terraces are laid on ramps) leaves concrete out, as it must for kerbs,
  slabs and floors; a road laid by the terrain wants its own ramped layer (or the terrain to mark its paving as ground).
- **FEAT-49** · open · P2 · S — **Open boats swamp in the page where node keeps them up**
  ([vehicles: known limits](../../engine/vehicles.md#known-limits)).
- **FEAT-50** · open · P3 · S — **X-ray and echo**: they draw the anatomy's pose per stance, not the figure's animated
  bones ([x-ray and echo vision: limits](../../engine/people/anatomy.md#x-ray-and-echo-vision)); the echo's organs faint; the knights' armour
  and helmets as dark opaque blocks over the radiograph (listed open after the round-3 fixes; round 5's entry says the
  kit is now dressed see-through by density, `sceneLook`: check before working on it).
- **FEAT-51** · open · P3 · S — **While the figures load** the stand-ins hold nothing in their hands
  ([stand-ins: limits](../../engine/people/city-and-crowds.md#stand-ins-while-the-figures-load)); the winterMorning driver is drawn with a rifle on
  his back; under a pattern the soldier's headset goes (CM); the Groom tab's style lists don't refresh when the
  hairstyle changes elsewhere (CM); the spell hall's film start hold timed out (40 s) with the detailed sculpt pending
  (DY).
- **FEAT-52** · open · P3 · S — **Editor and film oddities**: the office film came back once without its finishes after
  the lab and the motorway, cause not found ([CG](../PLAN3.md#phase-cg--the-office-raid-the-second-demo-film)); after a
  terrain stroke the ground-cover tufts over a raised spot keep their old height ([CN](../PLAN3.md#phase-cn--the-terrain-mode-on-scenes-built-in-code)).
