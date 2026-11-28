# To do: what is still missing

This is the one list of what the engine still lacks: the plan items not built yet, the known
shortfalls of what was built, and the open topics. What the engine does support is described in
[docs/engine](engine/README.md). Strike or move an item when it is decided or done.

## Open plan items

### Requested 2026-11-27: groups of agents, and designing objects

- ~~**Groups as a module in the top bar**~~ **Done (branch groups):** `👥 Groups: <name> ▾` after the Rig ([docs/engine/editor-and-tools.md › Groups](engine/editor-and-tools.md#groups-the--groups-module); [ai/groups.js](../src/ai/groups.js), [src/groups/](../src/groups/), [models/agentGroup.js](../src/models/agentGroup.js)): a library of named groups (squads, patrols, crews; flocks, herds, packs; schools, troops) with members, formation, behaviour, home area and side; ten presets; a stage that previews the behaviour; placed in Edit world as one object that expands into its members; run by Play; named by the Story; kept in saved scenes with a copy of the definition. The Rig's Squad designer moved there. What is left:
  - **Play's own flocking:** in Play a flock of birds is the world's birds (sim/animals.js: they walk, lift off together at a fright, wheel and settle), not the group's boids with its weights; a school is sim/fishSchool.js's boids with their own weights. The group's flocking weights (`groupBehaviour` on each animal) are carried but not read by the world's sims yet.
  - **A pack's own AI:** wolves run as working dogs on their own (ranging and searching round where they stand); no pack hunt (following a leader, surrounding prey) in Play yet.
  - **Follow the leader, grazing's move-on time and a polygon home area in Play:** the herds of sim/herds.js keep their own leader's way and radius (the group's home radius is used as their range); a polygon home only bounds the preview.
  - **Fish and apes on the stage:** a school is drawn as small darts (not render/seaLife.js's fish), apes stand where the preview puts them (the troop's sim is not run there).
  - **The Story** names a group in a choice's condition (down, alerted, fled); an action that brings a group into the running world (`spawn: 'Wolf pack'`) is not there yet.
  - **A group's members picked one by one on the stage** (to rig one, give one his own role) and a drag to set the formation's spacing in the view.
- ~~**Objects as a module in the top bar**~~ **Done (branch objects):** `📦 Objects: <name> ▾` after the Groups ([docs/engine/editor-and-tools.md › Objects](engine/editor-and-tools.md#objects-the--objects-module); [src/objects/](../src/objects/)): the model library's entries as named objects by heading, with a search, + New object…, Duplicate, Rename, Delete, Place; the sections Shape · Sculpt · Materials · Physics · Import/Export · Place; designed objects from the primitives (box, sphere, cylinder, cone, torus, capsule, plane) or a voxel block, sculpted with the body's brushes (one shared move, sim/bodySculpt.js `brushMove`; symmetry, a mask, undo / redo, stretched faces split), booleans (add, subtract, intersect: a BSP of our own, objects/csg.js; no CSG library was in node_modules), regions painted with sim materials; import of FBX, STL and PLY besides glTF / GLB and OBJ; export of one object as GLB, OBJ or STL; point clouds (PLY, XYZ / TXT, LAS) meshed in a worker (normals, signed distance, marching cubes, decimated, coloured); one photo to a relief (Depth Anything V2 Small by transformers.js 3.0.2 from the CDN, pinned, run in the browser; a luminance relief where it cannot load) or a closed slab; a photo's silhouette extruded or lathed; placed in Edit world (+ Add › From 📦 Objects), listed in the Rig (Gear & loadout › Props from 📦 Objects), named by the Story (`{ object, state: present | burning | destroyed }`); saved scenes keep the id, the name and a copy of its shape when small (else a missing-object cube named after it). What is left:
  - **Carrying an object in the Rig:** the Rig lists the library's objects; an agent holding one in hand or on his back (a prop as gear, on a bone) is not made yet.
  - **The Story's actions with objects:** a condition names an object; an action that spawns or removes one in the running world is not there yet.
  - **Sculpt layers:** the body's sculpt has named layers with strengths; an object's sculpt is one surface (undo by stroke, a mask), no layers.
  - **Screened Poisson:** point clouds are meshed by a signed distance from each point's tangent plane and marching cubes (closed where the scan is; an open scan's edges grow by the band); no screened Poisson.
  - **Textures through sculpting an imported file:** an imported model made sculptable becomes designed with its parts as regions and their colours; its textures are dropped (a photo object keeps its photo).
  - **Browser check (2026-11-28, captures in `%TEMP%/claude/objects-shots/`):** the picker, a sculpted sphere, a boolean (a box cut by a sphere, a torus added), a point cloud of 180 000 points meshed in the worker (7 s, 104 000 faces), a photo to a relief slab (the depth model loaded and ran: source "model"), a lathed vase, the five placed in a new scene. Left from it: a welded box or a boolean's cut edges shade with ragged saw-teeth along their sharp edges (smooth normals across 90° edges over the BSP's sliver faces): creased normals for drawing (split at sharp edges) are wanted, in the stage and in the written .glb.
  - **Booleans on big meshes:** the BSP is quick on primitives (tens of ms) but grows with faces: cuts on a mesh of 100 000 faces take seconds; the cutters are made coarse (detail 0.5). Cut walls are welded but not remeshed (long thin faces until sculpted, when they split).

### Browser check 2026-11-27, round 2: open look problems

Captures are in `%TEMP%\claude\verify-round2\`. Being fixed now: the timeLab and gravityLab problems and spells from the page (branch zonesFix); the Rig's UI bugs (branch rigAgents); the riders on bikes (branch riders). Still open:

- **winterPass** (branch winterLook, 2026-11-27):
  - **done:** the exhaust's puffs soft gaussians, wide and faint (a five-lobed rim read as stars);
    the wet road darker and glossier, the black ice a near-mirror bluish glaze (render/roadIce.js);
    the bridge deck laid as asphalt (models/wall.js `topFinish`: it was drawn as a roof's ballast
    gravel); the snow on the fields on the ground's terrace ramps, not voxel stairs (sim/snow.js
    `groundRamps`: lit treads and dark risers banded the fields in the low sun, the likely cause of
    the dark streaks: the simulation had no bare ground there); the car's snow cushions lit as the
    ground's snow (their unlit shader went dark blue at dawn).
  - **done (asked 2026-11-27: "wind can also take sand, leaves, snowflakes with it"):** snow blown
    by the wind (sim/snowDrift.js: scour, drifts in the lee, cornices, onto the road, onto parked
    cars; render/snowDrift.js: a ground blizzard and spindrift); the lee of what stands
    (sim/windShelter.js); flakes and rain carried by the wind where they are, eddying in a lee
    (render/rain.js); leaves stopped by walls, piling in corners and the lee (sim/foliage.js); sand
    carried on across a road (sim/sand.js `F.skin`). Docs: weather-sky-water.md.
  - **left:** see the browser check of winterLook (below, or its report) for whether the parked car's
    dark-blue box and the lapping car's slab over its roof are gone; snow on the windscreen's foot
    and in the wheel arches is not drawn as its own cushion (the pane's snow lies thickest at its
    foot); the road on the hill is still stepped paving (not a ramp).
- ~~**Sculpt mode's look:**~~ Done (2026-11-27, docs/engine/people-and-ai.md "The bare body"): a bare
  anatomical body to sculpt (sculpt.js `anat`, bare head and hands, everything carried hidden), the
  clothes over it reading the sculpt on the skin under them; the muscles' shares are their anatomical
  forms and the presets distinct (woman added); veins raised along the superficial veins' paths; a dab
  stronger, the brush painted on the skin, front/side/back and framing; the sculpt saved delta- and
  Rice-coded (~4× smaller). Left of it:
  - the bare body is sculpted in the held-rifle bind pose: its hands keep the grip's curl, its arms
    the rifle's hold (a relaxed or A-pose bind for sculpting would read better);
  - the pectorals still read a little round on the average man; the bodybuilder's lower thigh and
    calf show their bellies' ends as steps; the skinny man's pectoral edge shows as a ridge;
  - the bare foot and toes are simple; no nails on the hands or feet; the neck is the bare head's
    (thin for a heavy man: the head's mesh has no muscle of its own);
  - the woman's build is a man's body with her skeleton, breasts and hips: no face or pelvis of her own;
  - the veins' paths are per arm frame, not per vertex: a heavy sculpt (a grab) on the forearm can
    move the skin off them by a few mm;
  - the veins read faintly in the browser check (sculpt3-shots veins-*.png): soft ridges, most of the
    forearm's on its underside in the held-rifle pose; their width and height want tuning by eye in a
    relaxed pose (and a normal-map detail at the full LOD).
  - the first seconds in sculpt mode show the old clothed body as skin without legs, until the bare body is ready (sculpt3-shots build-average-front.png): it needs a waiting state.
- ~~**The sky behind the helicopter** in the office film: a fine dither over the whole sky, and a hexagonal dotted band at the right edge.~~ Done (render/clouds.js: blue-noise jitter turned per frame, the frames before held at low frame rates while the light is steady, the picture's edge kept from the last frame, a tent over the low-resolution picture; [weather-sky-water.md](engine/weather-sky-water.md#clouds)). Seen in the browser: the band gone, the stipple down to the film's own grain (verify-nightsky/heli_after_b2.png against verify-round2/o_heli.png).
- **Terrain take-over:**
  - Each rebuild after a brush stroke or undo takes 50–85 s in the city and the forest. It needs an incremental rebuild of only the columns touched.
  - A raise next to a building lifted its roof's ground and made it grassy.
- **Riders (after the riders fix, merged):**
  - ~~A rider's backpack and slung rifle float detached above his back when he bends to the bars. The kit doesn't follow `reachFor`'s spine bend.~~ Done: the worn kit put back on the skin each frame (operator/kitFollow.js; [vehicles.md](engine/vehicles.md#two-wheels-the-motorcycle-and-the-bicycle)).
  - ~~The motorcycle model itself is crude (boxes, flat panels, a block engine). It needs a real trail bike: frame, fork, swingarm, engine and exhaust, tank and seat shapes, knobbly tyres, PBR materials; the bicycle likewise.~~ Done: rig/motorcycleMesh.js on rig/bikeKit.js (5 draw calls a motorcycle, 8 a bicycle; near and far builds; [vehicles.md](engine/vehicles.md#two-wheels-the-motorcycle-and-the-bicycle)).
- **Body presets:** under the kit, the woman and heavy builds barely read. With echo on four men, the frame rate falls to 8–17 fps.

### Requested 2026-11-27: the editor's menus and navigation

- ~~**The Rig around named agents** (user, 2026-11-27: "a foot soldier, a knight, a sniper, … all
  from the human kind, each with a different skill tree, gear, hairstyle, clothes").~~ Done
  ([editor-and-tools.md](engine/editor-and-tools.md#agents-and-squads-the-rig)):
  - **done:** the top bar's 🦴 Rig picker lists the agent library by kind (Humans, Dogs, Animals,
    Vehicles), then the other rig objects; + New agent… (name, kind, start from), Duplicate, Rename,
    Delete; presets Foot soldier, Sniper, Knight, Samurai, Medic, Officer, Civilian (each its own tree,
    gear, hair, beard, clothes, skin, age and build); an agent picked is loaded whole onto the figure;
    **autosave** to the library, its state in the Agent section ("● Saving…", "✓ Saved");
  - **done:** the Rig's sections per kind: Agent (name, kind, notes) · Looks · Body · Skills · Gear &
    loadout · Clips · Hit zones; Looks its own section (clothing colour and camouflage, the period
    garments of operator/garment.js, hair, beard, skin, age, tattoos, chains, ropes); Body its own
    (bodyPanel and 🗿 Sculpt…); a dog's and an animal's looks (breed or species, coat, size, markings);
  - **done:** the skill tree as an overlay in the stage (under the top bar, the figure live beside
    it, Esc or ✕), and a skill's card: ▶ its animations on the figure, + Add animation (any clip, for
    him or all of his kind), ＋ New animation… on that skill, ✕ remove;
  - **done:** Edit world's From the Rig places the picked agent (one guard as designed: models/enemy.js `agent`);
  - **left:** Play does not pick the Rig's agent where it picks a character of its own (the walk-in,
    the player's man); dog and animal *markings* are kept with the agent but not yet drawn
    (models/dog.js, render/animals.js draw the breed's or species' coat); a dog, animal or vehicle
    agent is edited on the Rig's human stage (its own figure is not shown there); squad men of the
    squad designer carry their agent's added clips, a squad's men edited in Edit world do not.
- ~~**Panels piling up; hit zones a section of their own; subscreens staying on a module switch**
  (user, 2026-11-27).~~ Done ([editor-and-tools.md](engine/editor-and-tools.md#the-editors-layout)):
  one left dock (the outliner or the section's overlay), one right dock (the properties), the
  transport and Force box in one bottom strip between them (only in Clips and the acts' sections),
  FPS in the bar, one overlay at a time (stacked with ← Back), the overlays and panels of a module or
  section hidden when another is active and restored on return (editor/topBar.js, ui/overlay.js);
  the hit zones' list only in the Hit zones section, the zones drawn over the body there (they sat
  inside it, depth-tested: hidden), the picked one lit; the dragon's, phoenix's, helicopter's and
  vehicles' hit parts shown while their section is open.
  - **left:** Edit world keeps its own panels (outliner, properties, palette, the patrol and movie
    panels) as before: the rule is applied to the Rig; the dragon's, phoenix's, helicopter's and
    vehicles' acts and hit parts are still one section each (not split into Acts and Hit parts); the
    Rig's old standalone page (rig.html, without the editor's layout) keeps its old side panel.
- ~~**The browser check's round 2 (2026-11-27)**~~ Done: the Story ▾ picker opened from the Rig no
  longer draws the Story graph over the Rig (a stage not of the active mode is hidden: src/style.css,
  editor.js showStages) and Esc closes the picker; the Force box and the transport share the bottom
  strip; scrubbing, stepping or holding a clip no longer feeds the force and contact read-out (only
  playing it); Save as… is a popover under its button, not inline in the bar; the game menu's ☰ sits
  under the bar; place names lifted under the top bar are not drawn there; 🫀 Echo and 🦴 X-ray
  toggle off on a second click; the Story graph fits the view beside its side panel; sculpting folds
  the right dock and frames the figure in the free stage.
  - **left:** mouse-wheel zoom in sculpt mode: see the browser check below.
- ~~**The top bar in two levels.**~~ Done (editor/topBar.js; what is left: Play does not yet take
  the Rig's object where it picks a character or vehicle type of its own, only Edit world's palette
  does; Play runs the Story's storyline only from ▶ Run, not on every ▶ Play).
  - **Top row:** the modules, each showing its current selection: `🌍 Scene: <name> ▾`, `🦴 Rig: <object> ▾`, `📖 Story: <storyline> ▾`.
    - A module's selection is reused across the system. The rig's object is the one placed and played; the story's storyline is the one run in Play.
  - **Second row:** the active module's own tools.
    - Scene: ▶ Play · ✎ Edit world · ⛰ Terrain · ◇ Patrols · 🎬 Movie.
    - Rig: clips, loadout, gear, hit zones, squad.
    - Story: scenes, moments, endings, choices, ▶ Run.
  - Today the scene picker sits apart on the right, its tools are split across both ends of one flat row, and Rig's and Story's selections are hidden in their panels ([editor.js buildUi](../src/editor/editor.js)).
- ~~**The Rig redesigned**~~ Done (rig/stage.js `layout: 'editor'`; what is left: the vehicles' and
  the dragon's own controls are still their HTML widgets restyled with lil-gui's variables, not
  lil-gui controllers; room is kept for a clip transport bar at the bottom middle of the stage).
  Was: to the same layout and widgets as Edit world: the list on the left, the properties on the right, the stage in the middle, and the same panels, buttons and shortcuts. Today it has a style of its own and is clumsier.
- **Editing any animation in the Rig: done, what is left.** The transport bar (play, pause on Space,
  steps on the arrows, scrub, speed, loop, the hands' and feet's paths), the ✏️ Edit the clip folder
  (bones by the list, a click or a rotate gizmo; hands and feet dragged or pinned; the root) and
  Save / Save as / Revert to original are built (rig/clipTransport.js, rig/stage.js;
  [editor-and-tools.md](engine/editor-and-tools.md#editing-any-clip-in-the-rig-the-transport-the-clips-folder-save--save-as)).
  The parkour legs are fixed in the code that makes them (foot IK, the vaults' feet on the top, the
  climbs, drops and slide against their obstacles; test/parkourObstacles.test.js;
  [people-and-ai.md](engine/people-and-ai.md#parkour-over-up-and-down-obstacles-aiparkourjs-operatorrigjs)).
  The second round (user, 2026-11-27) is done too
  ([editor-and-tools.md](engine/editor-and-tools.md#undo-and-redo-and-the-keys-several-at-once)):
  - **done:** undo and redo per edit (↶ ↷, Ctrl+Z / Ctrl+Y; rig/clipHistory.js) and the keys several
    at once (the Keys section: picked, moved a frame, copied and pasted, deleted, scaled in time);
  - **done:** the built-in's own motion under an edited copy's curves and paths (faint, dashed), and
    ⤓ Bake to keys (the whole clip recorded into keys over the rest pose, to retime it);
  - **done:** src/data/clips.js, the shipped animations the boot installs under the browser's; ⇪ To the
    project writes it through the opt-in dev save (`serve.mjs --dev-save`, localhost only, that file
    only) or downloads clips.json for `node scripts/clips.mjs merge`;
  - **done:** the far crowd and the stand-ins walk as an overridden walk or run does (ai/crowdGait.js:
    its swing and period); every OperatorFigure plays the overrides as before;
  - **done:** a Save-as (duplicate, recording) of a parkour act keeps its move and is carried along its
    path over the obstacle; the feet at the Obstacle slider's ends fitted to its height
    (operator/rig.js fitParkour; the vaults' soles within 1.5 cm, the test tightened from 6 cm);
  - **done:** one transport bar for the Clips folder and both docked editors; the bar above the hint line;
  - **done:** the skeleton view (over the body, ghosted, alone; the picked bone; humans and the dragon)
    and the flow of the moves (trails by speed with frame and key ticks, onion, strobe, velocity arrows),
    built once per clip or edit (rig/motionViz.js).
  - Left:
    - the dog and the other animals are not on the Rig's stage, so their skeletons are not seen there
      yet (`boneSkeleton` draws any object with bones once it is); the phoenix, helicopters and vehicles
      have none drawn;
    - the flow (trails, onion, strobe) is for the human clips on the transport; the dragon has the
      skeleton only;
    - the docked editors' own edits (the card's ✏️ adjustments) are not on undo; Bake keeps the 17
      edited bones and the hips, not the weapon's or the fingers' tracks;
    - the crowd's instanced figures take the override's swing and period only (their shader walk has
      no other poses); seated, climbing and lying stand-ins are as before;
    - the parkour fit moves the feet up and down only (an obstacle's other thickness or distance is the
      root path's, as before).
  - (User, 2026-11-27.)
- **Sculpting agents' body, fur and cloth in the Rig: a full sculpting tool** (user, 2026-11-27; PLAN3's agent designer asked for "clothing and looks … skin, hair, a dog's fur and markings", built only as a few pickers: [ai/agents.js LOOKS](../src/ai/agents.js)).
  - **The body from the inside out:** the layers are bone, muscle, fat and skin, so what is sculpted is also what the hit tests use.
    - **Height and proportions** set on the skeleton itself.
      - Each bone's length and width: stature, limb, torso and neck lengths, shoulder and hip width, hand and foot size.
      - Height is the result, not a scale: the animations, IK and gear fit follow the new skeleton.
    - **Muscle:** per muscle group (neck, shoulders, chest, arms, back, core, glutes, thighs, calves), by volume and definition.
    - **Fat:** body fat overall and where it sits.
    - **Skin:** the surface over all of it, then sculpted with brushes.
    - Each layer shapes the one above it.
  - **The anatomy for the hit calculation:**
    - **Today:** the skeleton, arteries, veins and organs in [sim/anatomy.js](../src/sim/anatomy.js) have the same fixed measurements for everyone. Broken bones, cut vessels and bleeding come from them, and the x-ray and echo views ([render/anatomyVision.js](../src/render/anatomyVision.js)) draw them.
    - **Wanted:** they follow the sculpted body. Bones scale with the skeleton. Vessels and organs move with the bones and muscles. The depth of muscle and fat over each one is the sculpt's.
    - So a bullet's or blade's path through a heavy or a thin man meets what is really there:
      - what reaches a bone or artery;
      - how deep the protection is;
      - where an organ sits.
    - Mass, reach and strength follow from the body as well.
    - In the sculpt view, every layer can be shown, hidden and edited: bones, vessels and organs drawn as in x-ray and echo, with veins and arteries editable in their main paths.
  - **Body sculpting:** brush sculpting on the skinned mesh as the main tool.
    - Brushes: push, pull, smooth, inflate, pinch, flatten, crease, grab.
    - Symmetry, masks and layers (each a strength to dial in or out). The sculpt is kept as offsets on the base body, so it skins and animates.
    - Surface detail on the skin: visible veins, scars, tendons.
    - Faces join the faces lab's work ([faces.html](../faces.html)).
  - **Fur and hair:** grooming per vertex for dogs, animals, hair and beards.
    - Brushes: comb (direction), length, density, clump, curl, and colour or pattern paint.
    - Drawn as shells or strands by tier.
  - **Cloth:** a pattern editor.
    - Garments from panels (shirt, coat, trousers, boots, hat, period clothes), sewn round the body.
    - Fit, thickness, material (cotton, wool, leather, canvas) and colour.
    - Drawn with cloth simulation up close, by tier and distance. Garments replace the clothes painted on the soldier's body ([operator/garment.js](../src/operator/garment.js)).
  - **Saving:** saved with the agent (its library) and exported. Placed agents carry their sculpt, groom and clothes into scenes, Play and the films. Detail LOD by distance (the quality principle).
  - **The weather on the body, fur and cloth, animated** (user, 2026-11-27).
    - **Today:** mud from the terrain colours a figure in three zones, boots, legs and body, with how wet it still is ([sim/mud.js](../src/sim/mud.js), operator/shader.js `uMud`). Rain and wind don't reach skin, hair, fur or clothes.
    - **Rain and water:**
      - Skin, hair, fur and cloth get wet by exposure: rain from above and the wind's side, wading or swimming up to the water line, splashes.
      - Wet means darker and glossier, cloth heavier and clinging to the body, fur and hair clumped and flattened, drops running and dripping off.
      - Drying over time by the air's temperature, wind and sun; a shake-off for dogs and animals.
    - **Wind:** hair, fur and loose cloth (coats, capes, flags of a scarf) move with the wind's speed, gusts and direction, through the cloth and fur simulation. The body leans into a strong wind.
    - **Mud and dirt by the terrain:**
      - Splashes and caking where the body touches or kicks it up: feet, legs, knees, hands, a fall's side.
      - By the ground's surface (mud, sand, snow, dust, blood) and colour.
      - Fur clotted with it; washed off by rain or water, dried and flaking.
    - **Snow, frost and cold:** settling on shoulders, hair, fur and brims; rime on a beard; breath fog (exists for the cars' exhaust).
    - **Heat:** sweat on the skin and dark patches in cloth after effort.
    - **Simulated, not painted:**
      - Per-region masks on the sculpted body, fur and garments, driven by the simulation's weather and terrain.
      - The rig shows them live: the Rig's stage gets a weather panel to preview and tune.
      - Detail scaled by tier and distance; the masks are cheap.
  - **Phases:**
    1. ~~The skeleton's proportions and height, with the anatomy (bones, vessels, organs) following them in the hit tests.~~ Done (2026-11-27, [sim/body.js](../src/sim/body.js); docs/engine/people-and-ai.md "His body"): each bone's length and width per agent (presets and per-bone sliders in the Rig's Agent tab, Body), height from the bones; the figure bound to them through the skeleton's inverses (shared sculpt and shader), the clips fitted each frame (hips by the legs, hands to the grips, feet planted); the anatomy's bones, vessels and organs moved and scaled with the segments in the hit tests and the x-ray and echo (also on the Rig's figure); mass, stride and reach into mobility and the climber; saved with the agent, carried into squads, scenes and Play. Left of it:
       - the clips' own targets are the average man's: a very short man's hands fall a cm or two short of the rifle's grips at full stretch (the weapon is not pulled in), and contacts other than the grips and the planted feet (a ladder rung, a car's wheel, a partner's body in a drag) are not refitted;
       - the coarse prefilters before the anatomy (ai/enemies.js hit box 0.45 m, sim/ordnance.js `manHit` 1.85 m tall) and the eye height for sight (1.6 m) are still the average man's;
       - the crowd's and the city's stand-ins (render/crowdFigures.js), animals and dogs have no body yet;
       - normals are skinned without the inverse transpose: a strongly non-uniform bone (a very broad, short limb) shades slightly off.
    2. ~~Muscle, fat and skin layers, and brush sculpting.~~ Done (2026-11-27, [sim/bodyLayers.js](../src/sim/bodyLayers.js), [sim/bodySculpt.js](../src/sim/bodySculpt.js), [operator/sculptLayers.js](../src/operator/sculptLayers.js), [rig/sculptPanel.js](../src/rig/sculptPanel.js); docs/engine/people-and-ai.md "His muscle, fat and skin"): muscle per group (volume, definition), fat (overall and where), skin (veins, tendons, age, scars); the surface baked per design into his own meshes (near full, far coarse, a budget; no program of his own, nothing per frame); the hit anatomy's tissue depths and vessels follow, mass and strength too; brushes (push, pull, smooth, inflate, pinch, flatten, crease, grab) with radius, strength, falloff, X symmetry, masks, layers, undo and redo, stored sparse and quantized in the bind pose; the Rig's sculpt mode (🗿 Sculpt… in the Body step); the weather's per-region masks (`skinMasks`), the mud their first user. Left of it:
       - a near bake takes ~60 ms on the main thread when a sculpted design first comes within NEAR_DETAIL (a worker, or baking ahead, would hide it);
       - the lattice's 6 mm cells blur a crease finer than that; thin parts (fingers, ears) take a stroke on both faces;
       - definition is drawn by the displacement only (no normal-map detail of the fibres); the veins are a pattern, not the anatomy's vessels;
       - shadows are cast with the average body's low meshes; the hit zones (render ZONES) and the coarse prefilters are not widened with the fat;
       - the faces lab's faces are not sculpted with them (a sculpted face moves with the face rig approximately);
       - vessels and organs are shown in the sculpt view, not yet editable; the crowd's stand-ins have no flesh;
       - ~~the sculpt view draws the soldier's clothes as skin over his clothed sculpt~~ (2026-11-27: the bare body, `anat`).
    3. Fur and hair grooming.
    4. Cloth.
    5. The weather on all of it: wet, wind, mud, snow, sweat.

    The masks start with phase 2 for the skin, and each later phase adds its own.
- ~~**Gravity: everything feels the zones, and a gravity spell**~~ Done (user, 2026-11-27; [physics-and-sound.md](engine/physics-and-sound.md#gravity-and-time-zones-simgravityjs-simtimezonesjs), [people-and-ai.md](engine/people-and-ai.md#magic-and-telekinesis-aimagicjs-aitelekinesisjs)).
  - **Built:** the men, dogs and animals float (drift, grab holds, pull themselves out, land), jump higher and fall slowly in light gravity, are slowed or pinned in heavy (sim/zoneBodies.js), their way-finding keeps out of a zone they would float or be pinned in; ragdolls, rigid bodies and the vehicles' world feel the zones (a car's grip from its weight, lifted in reverse); grenades, arrows, rockets and thrown men bend; hot gas rises against the local pull (a flame weightless a ball); a fountain's jet bends, a pond lifts out as globes weightless (sim/zoneWater.js, models/waterJet.js); sand and snow by the pull. The spells weightless, light, heavy, lift, well, push and dispel (ai/zoneMagic.js), used by the AI casters (ai/zoneTactics.js). Scene `gravityLab` (a guard floating off, fountains).
  - **Left:** bullets do not bend in a gravity zone (rays; centimetres at fight ranges); the voxel water and a collapse's falling voxels keep the plain gravity (only the fountain's drops and the globes feel it); the squad's nav grid does not route round a zone (a man stops at its edge); a ward against a spell (a dispel ends one); the walker's (your) float is walk/walk.js's own; the gravity spell's look is the zone's shimmer and the cast's flash, no dust and debris pulled yet.
- ~~**Gravity and time zones: what the browser check found**~~ Done (2026-11-27; [physics-and-sound.md](engine/physics-and-sound.md#gravity-and-time-zones-simgravityjs-simtimezonesjs)).
  - **Fixed:** timeLab's bubbles sat with their middles 3.7–4.2 m up (a sphere's middle is half its width over the ground), so no fire, round or guard was in one: sunk round their props (a test checks the rate at each fire, the maple, the rifle's line, the guard's route); the stasis comes on at 6 s (its fire burning first); the jet arcs in from 2 m outside and hangs at the top of its arc, its drops drawn as streaks; a deep core (0.004) on the rifle's line where the rounds crawl, seen (a round hangs only under 0.001 now); the guard deaf to the rifle on a drawn round through the slow bubble. gravityLab's fountains drained their basins in under a minute (their drops landing outside) and then threw nothing: the mains top them up; the jet's speed is for its height under the pull there (weightless it leaves slowly and hangs as a cloud). Its globes drifted to the roof: slow now, kept under 3 m over their water and inside their zone. A brazier per bay; the air in a zone keeps the wind apart from what the fire drives (weightless no draught round the flame), the heater flame stands against the pull (a ball weightless), the drawn flames and sparks rise and fall by the pull; the wind down to 0.8 m/s. The floating guard treads the air with a slow tumble and roll about his hips, swims along a hold. The zone spells on U / Shift+U and I in play; their durations 8–9 s at no skill. The zones tinted as a volume, the gravity colour by its pull (the moon a grey-blue).
  - **Left:** the float pose is the treadWater and swim clips turned about the hips, not a clip of its own (one in operator/rig.js would be better: arms drifting up and forward, knees half bent, the neutral body of weightlessness); the air grid is 0.4 m in the labs, so a brazier's flame is a cell or two: the ball and the lean show in the drawn flames and the smoke more than in the field; a weightless jet's drops go at 30 s rather than gathering into globes; the volume tint is not cut by what stands inside a zone.
- ~~**Time zones and a time spell**~~ Done (user, 2026-11-27; same pages).
  - **Built:** the time zone (models/timeZone.js, Edit world: box or sphere, soft edge, rate 0 stasis .. fast; sim/timeZones.js), the rate blended across its edge (nothing jumps in speed). Inside at its rate: the men, dogs, animals and their clips (held in stasis), rigid bodies, vehicles and ragdolls (a per-body scaled step; fixed in stasis), grenades, arrows, rockets (the fuse too), bullets (crawling through a slow zone as a seen round, hung in stasis, a shot again out of it), the solids' heat and fire (dt × the rate of the air cell over each voxel), the air's heat, smoke, flames, gas and flow in its cells, debris, shards, leaves, water drops, snow settling, the sound from inside (pitched). The look (render/zoneFx.js): the edge shimmering, blue slow, ice stasis, warm fast, trails in fast zones. The spells slow, haste, stasis (and dispel). Scene `timeLab`.
  - **Cost:** measured in one process, the same scene (a burning stack, three guards, a crate; 28×8×20 m at 0.2 m) stepped in alternating batches against the tree before this work: without zones no difference beyond the noise (2.78–3.16 ms against 2.97–3.36 ms a step, the order of the two deciding which is faster); with a gravity and a time zone over it about 7% more (2.18 against 2.03 ms).
  - **Left:** something half in (a man's arm reaching in) takes the rate of his middle; from inside, the world outside does not race (the camera and your own walker are not in a zone's time); rain and the drawn snow falling are not slowed (render-side); the air's mixing and its heat exchange with the solids are not split by rate within a step (the change is scaled as a whole); the GPU air does not model zones (the CPU takes over while there is one); the fountain's drops are points, the globes plain spheres (no merging, no surface tension).
- ~~**The night sky**~~ Done (user, 2026-11-27; [weather-sky-water.md](engine/weather-sky-water.md#the-night-sky-eclipses-stars-planets-meteors-the-aurora)).
  - **Built:** eclipses on their real dates from the sun's and the moon's positions (the sun and the moon now Meeus 25 and 47 with the nutation, ΔT and the moon's full parallax: sim/sky.js): the solar one partial or total by place (the 12 August 2026 eclipse total in Burgos at 18:29 UT, its greatest off Iceland as published), the moon's disc over the sun's, the corona, the horizon's glow all round, the sky a deep twilight in totality and the ground's light, the eye and the agents' sight with it; the lunar one greyed in the penumbra and copper-red in the umbra (2025's and 2026's total ones within 2 minutes and 0.01 of their magnitudes), the moonlight with it; Weather › Sky › Eclipses jumps to the next one (solar or lunar here, a blood moon, a total solar one at its track: sim/eclipses.js). The moon orange, larger and flattened low down. The stars of the Yale Bright Star Catalogue (5080 to V 6.0, public domain, 42 KB) wheeling round the pole for the latitude, coloured by spectral type, dimmed and twinkling low down; the Milky Way with its dust lanes (procedural, in the dome); Venus, Mars, Jupiter and Saturn where they are (Standish's elements). Meteors any clear night and the seven showers on their dates with their radiants and rates, a fireball now and then. The aurora by geomagnetic latitude and a Kp setting (Weather › Sky, `&kp=`), curtains that ripple and drift, lighting the snow and the water a little and the agents' night (`skyLightOf`). All by tier (render/nightSky.js `SKY_TIERS`). test/nightSky.test.js.
  - **Left:** no constellation lines (the real stars make them out; an overlay would want the IAU stick figures); the stars' proper motion, nutation and aberration (≤ 20") and the planets' light time are left out; the Milky Way is procedural (no panorama), its brightness tuned by eye; Mercury and Uranus are not drawn; the aurora's oval follows Kp alone (no substorms, no solar-wind data) and its curtains are a few ribbons, not a volume (no raymarch tier); its light on the water is the sky colour's tint, not a reflection of the curtains in the mirror; the eclipse's shadow does not sweep across the ground as a visible edge (the whole scene darkens together); a solar eclipse's darkness is the sky's elevation look, not a sky model of the shadow's edge.
- ~~**Terrain mode on scenes built in code.**~~ Done: **⛰ Take over this ground** beside "+ New terrain" ([editor/terrainMode.js](../src/editor/terrainMode.js), [models/groundTakeover.js](../src/models/groundTakeover.js), the terrain's height map [models/terrainHeightmap.js](../src/models/terrainHeightmap.js); [editor-and-tools.md](engine/editor-and-tools.md#terrain-the-ground-from-above)). The docks, the city and the great forest rebuild from their terrain voxel for voxel (test/terrainTakeover.test.js); the height maps 5–43 KB saved. What is left:
  - What a generator placed at its own ground's height (trees, props, a quay's posts with a fixed height) stays at that height when the ground under it is raised or lowered; objects with y *auto* do not follow either (they are placed on the generator's ground, before the terrain).
  - The generator still runs and its ground is stripped each build (~0.1–0.3 s more on the city and the great forest); a generator changed in code later changes what is stripped, not the terrain.
  - Each place of a world is taken over by itself (its own terrain); the land round a place (render/edgeGround.js, the archipelago) and the sea (not voxels) are not part of it.
  - Ground under a structure that is lowest in its column (a cellar's floor, a quay wall sunk in the land) and ground above a structure stay the generator's.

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

### Requested 2026-11-23

Requested 2026-11-23 (the car dynamics on 2026-11-25), split by domain, an agent each; all built
(PLAN3 phases BV–CI: what was built, its files and tests are there). What each item has left:

**The principle: quality scales with the hardware.** On the development laptop (Intel UHD,
integrated GPU) the best look its performance allows; on better hardware the same scene looks better
and still runs smoothly. Every feature has tiers (render/quality.js): the integrated GPU's baseline,
made as good as possible, and on a discrete GPU more detail, distance, resolution and samples, full
simulation instead of a stand-in. The adaptive quality picks the tier by measured frame time;
per-character work (faces, cloth, hair) is level of detail by distance.

- **The quality audit of the existing features: partly done**
  ([PLAN3 phase CF](plans/PLAN3.md#phase-cf--quality-scales-with-the-hardware-the-audit)). Left:
  - **Textures:** 2K sets on ultra (37 layers × 2 arrays are ~1.6 GB at 2048: arrays of only the
    layers a scene uses, an index table, and the 2K scans fetched by scripts/fetch-textures.mjs); a
    switch up to 1024 reads each baked layer back for the cache in one go (a stall of ~1 s on the
    first visit), not spread over frames.
  - **Shadows:** cascades, or a shadow camera fitted round the view (view.js sizeShadows covers the
    whole world once); contact shadows.
  - **Reflections and AO:** screen-space reflections on water and wet ground (none yet); GTAO's
    samples are a define (8 high, 16 ultra): the climb high → ultra compiles it once.
  - **Figures:** the clothing shader's weave and folds (no detail knob), hair (a painted texture, no
    strands), cloth and hair simulation on figures (none yet).
  - **Creatures:** more fur shells on ultra (built at construction: render/animals.js `SHELLS`,
    dogs.js, beasts.js); the herds' LOD (sim/animals.js).
  - **Vegetation:** tree and leaf-card density at build (render/trees.js `cards`), the grass fur's
    reach (grassFur.js `FUR_RINGS`), forest billboards (none yet).
  - **Water:** the caustics' loop (render/waterOptics.js, fixed at 3), underwater fog, the spray
    pools' sizes (waveSpray.js `MAX`). **Effects:** particle pool sizes (flames.js, impactFx.js: built
    once), the smoke's grid at full resolution (render/volume.js).
  - **World:** the view distance itself (the far plane is the world's size; viewReach moves only the
    edge's fade). **Simulation:** the quiet places' 10 Hz heat, the GPU air on a discrete GPU, the
    sea's spray and buoyancy samples: not touched (tests rely on their outcomes).
  - On this laptop auto now holds medium (`perfTiers`, 2026-11-26: the governor keeps the look
    where a lower tier buys no smoothness; see [Performance](#performance)); medium is still far from
    30 fps there. On a discrete GPU, see that it starts at high and climbs to ultra, and measure each
    tier's cost.
- **Figures: facial animation: built**
  ([PLAN3 phase BV](plans/PLAN3.md#phase-bv--faces-that-move)). Left:
  - the close-ups in the scenes (the captain's papers, the tavern's locals, the intro's gentleman) to
    be taken again after the merge (seen in the lab: faces.html, `hair=beard`, `clay=1|2`, `cy=`);
  - the brows are painted bands, the hairline the sculpt's staircase in relief (its colour blended),
    the upper lid's show a little large; no tongue; the lashes one colour; no wrinkles with the
    expressions, wet eyes or tears;
  - beard styles (short, a moustache alone, sideburns) and the shell's strands; grey only by colour;
  - the lips follow spelling, not sound (no phoneme dictionary, nothing timed to the voice's audio);
  - the captain's line at sea has no man to say it; yardTalk's lines, the squads' radio calls and
    shouts move no lips (shoutAt / orderAt are read by faceStateOf, nothing sets them);
  - no suppression value per man; the frigate's crews show only dead, knocked down and hauling;
  - a figure on its low meshes has no rig: on ultra figDetail (14 m) cuts faceFar (18 m) short;
  - the shadow pass draws the face at rest.
- **Sky: real clouds with shading: built**
  ([PLAN3 phase BW](plans/PLAN3.md#phase-bw--clouds-with-shading)). Left:
  - the moon's disc is drawn over the clouds, only dimmed by the cover;
  - the sun's beams (cloudShafts) are in the sky's picture only, not in front of the scene's geometry
    (a post pass with the depth, like the ground fog's);
  - the volume is not in the water's mirror nor the environment map (both get the flat layer); from
    above the layer (a flight over 1200 m) the clouds are not drawn over the ground;
  - one map repeated (4 km for cumulus): far off its rows can be told; no cirrus layer, no anvil on a
    storm's towers, no cloud of its own over a weather zone's shower;
  - tankDuel's conjured night not looked at again in the browser.
- **Shores: sand banks and dunes: built**
  ([PLAN3 phase BX](plans/PLAN3.md#phase-bx--shores-sand-banks-the-swash-and-dunes)). Left:
  - two straight dotted dark lines across the dry sand and the dunes (water4's A2-dunes-edge,
    A2-dunes-a: cause not found; the path's footprints or a terrace edge's faces?) and a light lip
    where the shore skirt meets the box's edge; the skirt is the edge's profile carried straight on
    (no dunes out there); the lowest tier keeps the sand's lattice (no hex tiling);
  - the dune foot (z ≈ 36 m in `dunes`) keeps a trough a few cm deep; render/sand.js's ripple decals
    are flat quads at the voxels' tops, not on the ramp;
  - the camp island's south shore and the intro's beach still have the old low bank and turf voxels
    (pass `rows`, `bars` and lay `beachShore` in models/campIsland.js);
  - the drawn marram is not in the simulation (it does not burn, shelter or hold the sand);
  - the swash is drawn only: it does not wet the sand's columns (sim/sand.js), move the shells, or
    reach a walker's feet (sim/wading.js); the ocean's own surface still runs up the slope over it;
    the ripple marks follow the wind's waves, not the bars' refraction; the tide does not move the line;
  - other basins (a trough, a well, a lock) are drawn column by column (`basinsOf` knows only the
    fountains' ponds); the castle pond's stone ring stands ~0.6 m outside its water with a trench
    between (render/castleCourt.js).
- **Animals: afraid of water; apes; schools of fish: built**
  ([PLAN3 phase BY](plans/PLAN3.md#phase-by--water-shy-animals-apes-schools-of-fish)). Left:
  - the apes: the young do not ride their mothers; no nests at dusk; a charge always stops short and
    what the silverback throws does not hurt; no play; their bodies do not collide with men or each
    other; a round does not wound them (no ray test: sim/fear.js rayAnimal);
  - the coat's shells have no self-shadowing and no wet look; the sheen is the material's lobe, not a
    hair fibre's (Kajiya-Kay / Marschner); the saddle laid on by place; monkey strands are the apes'
    shell at a finer density;
  - skinning is linear (an armpit, a sitting monkey's rump stretch a few cm); the eyes do not follow a
    gaze; the lids are shells over the eyeball, not folds of skin;
  - fish: no feeding or shape by the time of day; an obstacle is a capsule; steered on the CPU (a GPU
    pass would carry thousands); the bait ball is flattened and never feeds the hunter; the reef's
    framed school roams off (no camera that follows a school);
  - the creature sculpt worker is not inlined in the single-file builds (falls back to the main thread);
  - water-shy: the bank is felt by probing ahead, not planned round (an animal on a spit between two
    waters can stand stuck); bridges and fords are not sought.
- **Dog scent: what fades it: built**
  ([PLAN3 phase BZ](plans/PLAN3.md#phase-bz--the-dogs-scent-what-fades-it)). Left: tar is only the
  `pitch` material or a scene's `w.tarAt` (the city's streets are concrete); rain washes a trail under
  a roof as well; turbulence near a fire or in a downwash does not break the cone; no scene shows it
  (a trail through a stream, a dog casting on the far bank).
- **Soldiers: entry from the roof, calls, marking targets: built**
  ([PLAN3 phase CA](plans/PLAN3.md#phase-ca--soldiers-in-through-the-windows-a-blocked-way-laser-marks-flares)). Left:
  - window entry: laminated glass is not entered (no charge or cutter for it); no flashbang before
    them, no cover from the roof; the clips (rappelHold, placeBreaker, windowSwing) need a pass in the
    Rig and the rope hangs straight (not swinging with the man); inside they hold their corners (the
    next rooms are the squad's own clearing); no sound or subtitle for the breaker beyond the glass;
  - blocked way: the guards and the city's people do not call or use the marks; rubble told from an
    obstacle by an ownerless voxel; a swimmer just swims; a blocked stair between floors not marked;
  - laser: no order or key for the player to mark; a jet tasked through ai/flight.js gets the point
    once; the enemy does not react to a dot on him (`dotsNear` is there); the beam is not stopped by
    glass or bent by water;
  - flares: no clip of the shot; the light has no shadows (ultra could); guards and animals do not
    react; the player has no flare gun; a green star means the same as a red one.
- **Senses: mirrors, reflections and glass: built**
  ([PLAN3 phase CB](plans/PLAN3.md#phase-cb--senses-mirrors-glass-and-the-light)). Left:
  - the avoid step is only decided (e.mirrorAct.to), not walked; covering one's own reflection not done;
  - the windows' glass states are not drawn (render/windows.js: frosted, misted, blinds, curtains),
    nor in the window model's editor params; other glass (the office's windows, a car's) is plain
    unless set in w.paneStates; screen-space reflections not done; the dragon untuned;
  - the convex mirror shows the room from a cube map at its middle (render/surveil.js convexCube: a
    face or two drawn again a frame, by tier), not a true reflection of each point (the parallax is
    off for what is near it); the lowest tier keeps the polished surface (a dark disc at night);
  - the light: the furniture lamps do not go out with a cabinet's power; the lights are not occluded
    (LIGHT.through ~1/8 through a wall); a fire's light by voxel counts, not flame size; an indoor
    world (sky: false) is lit day and night; explosions give no flash; the player's view of the dark
    is the renderer's; a scene with view.dark counts as underground (no moon).
- **Objects: security cameras and their power: built**
  ([PLAN3 phase CC](plans/PLAN3.md#phase-cc--security-cameras-and-their-power)). Left: the cables
  are drawn as they run (under the ceiling, square to the walls) but go straight through the walls
  they cross (no ducts, no ceiling void); a camera cannot be covered (a bag, paint); the darken drill stops at contact and
  tries again only after 45 s; in surveilPost the first contact is still at ~4 s (a guard's torch over
  the team at ~36 m: the team's start or the guards' round wants moving); the feeds skip
  post-processing (no CCTV grain); the monitors give no light into the guard room; no UI to switch a
  cabinet or cut a cable as the player.
- **Vehicles: exhaust fumes and a car in winter: built**
  ([PLAN3 phase CE](plans/PLAN3.md#phase-ce--exhaust-the-car-in-winter-shaped-car-bodies)). Left:
  - the city traffic's lofted bodies (render/carBodies.js) get no frost or snow; a van's or truck's
    glass is opaque-ish over its box (no cab, except the office film's van: render/carShape.js
    vanCab); no lamps lit on the shaped bodies but the office film's; their doors do not open; burnt
    holes show as dark dents;
  - no player controls (wipers, washer, heater, a scraper in hand); no brush clip; the snow sliding
    off is not drawn falling (c.winter.events);
  - to check: a windscreen under deep snow (a fix went in after the last shot), the frost's glints in
    a low sun, the driver's scrape pose; the blue car's `sight` stays ~0.01 as it drives off (sightOf);
    the scene takes ~3 min to be ready on this machine;
  - the cabin overheats with the heater left on (no thermostat: 45 °C after 15 min); the edge
    ground's snow keeps the starting height when the snow melts;
  - hot water on very cold glass does not crack it; no CO of its own; a garage's fumes hurt no one.
- **Vehicles: the ground, the weather and the slope under the wheels; the wind on the car: built**
  (the user's request of 2026-11-25; [PLAN3 phase CH](plans/PLAN3.md#phase-ch--the-road-under-the-wheels-the-weather-and-the-wind-on-a-car)). Left:
  - not yet seen in the browser (`winterPass` still loading after ~5 min on the loaded machine);
  - the road ice is not drawn (a glaze's shine, frost's white on the road, slush's grey); the HUD does
    not show c.ground.label / c.wind; the car sound does not use the wind or the slush;
  - the SUV (sim/suvDynamics.js), the bikes and the tank take no wind or split μ; a parked car asleep
    is not blown;
  - the body still meets a terrace's corner on a 0.5 m grid now and then; the grade felt there wavers;
    a car spun on the bridge's ice takes long to get off it;
  - no salt or gritting, no snow ploughs, packed snow does not polish to ice, no ABS;
  - aerodynamics are a flat plate per car (no yaw curves, no shelter behind a truck or in a cutting).
- **Sound: wooden floors creak: built**
  ([PLAN3 phase CD](plans/PLAN3.md#phase-cd--wooden-floors-creak)). Left: not heard in a browser
  yet; the frigate's decks at sea are not voxels (a host.surface of 'oak' would make her crew and a
  boarding party creak); her crew, the guards walking alone and the animals make no footfalls; ladders
  have no caller; the player standing still does not shift his weight; a sneaking agent's path does
  not go round a known board (a path cost on m.knownBoards); stairs have no groan of their own.
- **Demo movie: the office building and the lab: built**
  ([PLAN3 phase CG](plans/PLAN3.md#phase-cg--the-office-raid-the-second-demo-film); shots in
  office2-shots). Left:
  - seen wrong, not fixed: the office come back to after the lab and the motorway was drawn without
    its finishes once (E-arrival-building.png: the props kept or rebuilt on the place's return, or the
    tiles' voxel check after the lab's beat?); the muzzle-flash shot (now exposed for the dark window)
    and the lab benches' shot (the door leaves moved) not seen again;
  - to check: the light panels' strength (1.6 emissive), the plaster on the facade, whether the hold
    reads as a freeze (no loading mark), the driver behind the wipers (he may sit lower than the dash),
    the lab in gas bright near the lamps, the motorway's tail shot milky (the rain's beams and spray);
    a sliver of the old surface inside a window's frame;
  - the finishes are the office block's own (no general facade system for the city); the doors drawn
    open never close; no stairs (Hawk comes down between beats by a cut);
  - not jump-safe backwards: windows, the blown door and glassware not restored;
  - the guards are puppets for the whole film; the laser's fire mission does not strike by itself;
    the gunner's pane is broken by the film before he fires;
  - the gas hardly leaves the lab; the choking is a hit clip with no cough;
  - sound: no heli rotor, no radio voices;
  - mended 2026-11-27 (officeLook): the motorway's smoke wall (a jump back read as a 3400 m/s crash,
    a stalled frame while the place loaded as a 7 m/s one for every car, the steaming wreck's steam
    piled up in the held air: sim/occupants.js TELEPORT, sim/suvParts.js
    stepWreck); the window panes' rough stone (a voxel of wall left behind each pane); the walls'
    and pillars' rock look (the concrete scan calmed, the walls painted); the fume hood and the lab's
    door modelled; the throw shot side on. Left: the fume hood's model stays when its voxels are
    blown away; the lab door's frame stays when the door is blown (meant), the cables of the
    office's cameras run under its ceilings through its walls.

## Known shortfalls

- The clouds' volume under a closed storm deck (office heliCall): the honeycomb is gone, a faint fine lattice
  of the interleaved-gradient jitter is left at a few frames a second (the blend with the frames before keeps
  little when frames are slow: `cloudBlend`). A per-frame rotated or blue-noise jitter would take the rest.

- Tests that fail only on a loaded machine or in a long batch (they pass alone; 2026-11-23, added to 2026-11-26): riverPatrols "a day: both squads out at 08:00…" (random: a boar, the dog's search; it still failed once in a batch beside a browser run), waveSpray "costs… per frame (the spray)" (13–35 ms against 16 with load), frigateCrew "a crew of 60… under a millisecond", forestCreatures "cost bounded", frigateBoarding "the men who go down fall as ragdolls…" (once, a fallen man inside her hull), sceneryPolish "the pasture: the herds keep to their ground…" (once in a batch), animalsHerds' cost bound, the cost bounds of introMovie and officeMovie ("the costs per beat"), submarine "…within a cost bound", kraken "its step is cheap", worldSurface's timing and batch tests ("the surface shaded again within a budget a frame", "a chunk meshed again: only its batch shaded with it"), carSight (the heater clearing the screen over minutes of simulated time) and riverBank ("driven to it, they stop at the edge and call").

- Left from the browser check verify7 and the fixes after it (the night's light, the kraken, the sea:
  [PLAN3 phase CI](plans/PLAN3.md#phase-ci--the-nights-light-and-the-fixes-after-the-seventh-browser-check);
  fixed since and so off this list: the kraken's white blobs (the stand-ins), the fish not drawn, the
  torch cones, the night's exposure, the monitors, the stars, the faces' mouth pits, stipple, glasses,
  beards and hat brims, the figures' load watchdog, the pond's jets, the dunes' lattice, the
  submarine's wires, the office film's walls, helicopter and jumps):
  - the frigate's waterline: the foam line is thin from off her side, and the lowest strakes' plank
    ends make a stepped lower edge where a trough bares them (render/frigateHull.js: boxes per strake,
    not a smooth skin); she does not heave with the waves (her pose's y is the still sea's);
  - the kraken after a jump to its beat is a flat, unlit red-brown stand-in for a few seconds while its
    skin's programs compile (A3-kraken-40-a, -41-a): compile them ahead (the beat before, or the
    place's prebuild);
  - the submarine's flooding holes still read as rows of dark dashes from afar;
  - the night's beams: no soft edge where one meets a wall or the ground (a soft-particle depth test),
    no shadow inside it (a window's frame does not cut it); the weather zones' local fog not read; a
    signal flare's light still soldierFx's own;
  - the exposure is worked out from the light model, not measured from the frame (no histogram);
    the intro's cinePost lens exposure comes on top; the town's glow only where the world says town;
  - the intro's own storm beat not captured again (its load is over the browser lock's 5 min); the
    black band at the horizon under a flash mended by the fog's colour but not seen again;
  - the intro's jump back keeps the dock's surface and props; the trees, the crowds' figures and the
    frigates' drawings are not kept by place (view.setWorld's ~1 s); the tier stepped down to the
    lowest by itself mid-film.

- The period figures (operator/garment.js: clothes drawn on the skinned body, faces painted): they are still the soldier's sculpt underneath, so a seaman's or a gentleman's legs keep a trace of the combat trousers' thigh pockets and knee pads (pulled in, not gone) and his feet the boots' shape (shoes and bare feet are painted on it); the shoulders are the soldier's (broad, padded); the coat's skirts are one skinned shell (no cloth simulation: in a deep crouch or a stride a thigh can show through); the folds are bump only (the silhouette is the body's); hats, kerchiefs, aprons, a woman's skirt and shawl are still rigid pieces on the bones; the eyes are real now at the full and game spacings (operator/faceRig.js: eyeballs, lids, the mouth cut; painted only on the far and low sculpts; the mouth's corners sealed since faces2: PLAN3 BV). A sculpt of its own for the bare body (no pockets, no boots, a neck and shoulders of a civilian, the real eye opening) would take these away. The clothed figure costs ~25 % more GPU time per covered pixel than before (figure lab, five figures filling the frame: ~57 → ~71 ms on the shared machine), with half the draw calls (81 against 172).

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
- The full test suite runs about 35–40 min; the tests that fail now and then are listed at the top of
  this section (under load) and under *Verification* below (by seed).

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
- **The frame at medium and the auto tier** (`perfTiers`, 2026-11-26; Intel UHD, the machine shared
  and short of memory, ~70 MB free at times: take differences under ~15 % as noise). Frame time p50 in
  ms (mean in brackets), the intro held at the dock, ~10–40 s after the loading screen:

  | Scene | Before, medium | After, medium | Before, auto | After, auto |
  |---|---|---|---|---|
  | dock (intro) | 200–216 (186–200) | 167–183 (164–180) | lowest, 144 | medium, 149 |
  | city | 216 (197) | 200–233 (184–228) | lowest, 179 | medium (tried low once, undone), 266–465 (machine at its most loaded) |
  | greatForest | 365–725 (357–758) | 271–350 (264–337) | lowest (page blocked) | medium (tried low 27 s after the loading screen, undone), 450 (loaded) |
  | threeTrees | | | medium → lowest at ~58 s | medium (tried low once, undone), 200 (61 draws: the simulation's) |

  Draws a frame at medium (renderer.info, with the shadow pass): dock 965 → 302–604, city 1172 →
  576–980, forest 589 → 461–583; triangles dock 3.5 M → 1.5–2.6 M, city 4.2 M → 3.2 M. The view's
  share (the lap profiler, ms a frame): dock 122 → 90–97, city 90 → 74–83, forest 274 → 120.
  What changed:
  - **The governor** (render/quality.js `governFrame`, `autoStep`; view.js `governQuality`): the
    median of ~2 s windows; frames that compiled shaders, while a place is prebuilt, behind the
    loading screen and 20 s after it, after a switch and lone hitches left out; a step down kept only if the frames
    came under 40 ms or 25 % faster, else undone and held 5 min. Before, it fell to the lowest in each
    scene for nothing: lowest was ~12–30 % faster, still 100–180 ms. test/qualityGovernor.test.js.
  - **The crews** (render/frigateCrew.js): full figures within the tier's `figFar` (medium 23 m,
    ultra 40 as before; ~20 draws each, ~12 more in the shadow: most of the dock's draws), their
    shadows within 2 × `figDetail`, posed every frame within 9 m, further by `animRates`; the crew's
    group matrix only (every figure's bones were composed a third time a frame).
  - **The sun's shadow** every other frame on medium and below (`shadowEvery`, at once on a refit).
  - **Trains** (render/railTrain.js): a car's door leaves merged while its doors are shut (a four-car
    train 288 → 148 draws; the city's trains were ~270 of its ~600 draws a frame).
  - **The surface's worker jobs** (render/worldSurface.js `chunkJobSteps`): gathered over frames
    within the meshing budget (a chunk's samples with the ramps' margin are ~170 000 voxels, ~800 000
    for a coarse one, 20–30 ms each): they were a fifth of the burning forest's frame and ~12 % of the
    dock's (its neighbouring places meshed in the background).
  - Tried and reverted: the GPU air left on the CPU while its readback is late (the city's air 40 →
    59 ms a frame, the dock's 19 → 24: the GPU's late steps cost less than the CPU's own).

  What is left, by its share of the frame at medium (CPU profiles):
  - **the simulation**: the city ~45–50 % (the heat step: the air 40–45 ms, the activity scans
    30–43 ms, the solid passes ~20 ms; the city is not quiet, so the heat steps at 20 Hz), the dock
    ~28 %, the forest ~30 %. At 5–6 fps the heat step runs every frame and the activity scans look
    at everything (K = 1): the cost falls as the frame does. The GPU air's round trip is 0.25–1 s on
    the shared iGPU (half its steps late); its uploads in the city ~7 MB a step;
  - **native time** (`(program)`, ~30–35 %): the GPU's own time and the driver; the GPU timer queries
    are not available under ANGLE here, so the GPU's frame was not measured apart;
  - **draw submission** (three.js renderObject, setProgram: ~8–10 %): the city's buildings (~140 draws
    and 1.3 M triangles a frame under one group), the windows' instanced frames (~0.7 M triangles),
    the stations (~80 draws: sign panels each with its own texture: an atlas would merge them), the
    figures (~20 draws each: one skinned mesh per figure would be ~3);
  - matrices (`updateMatrixWorld` ~3 % now), the crews' posing, `structure()` (2–6 ms a frame).
  So 30 fps at medium is not reached on this laptop: the view is ~75–120 ms and the simulation
  60–100 ms of each frame.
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
  - after the loading screen the quality stepped down to the lowest on this machine: the governor
    now keeps medium where a step down does not make the frames smooth or 25 % faster
    (`perfTiers`, below).
- tankDuel at night: the ground was exactly black under the conjured night. Fixed by the browser
  check verify6 (adb2bcd): the hemisphere's share was cut to 40 % at night as if the environment
  map carried the sky, but the night's map is near black; it is kept whole by night now. The night
  pass night2 then set the night's exposure from the light model (render/nightLight.js), and
  verify7 saw the conjured night navy, not black. Left: its conjured fog barely shows at night.
- The stand-ins (render/crowdFigures.js) have no arms that hold anything: a captain's papers float
  at the pose's point beside his stand-in until his full figure is drawn.

## In progress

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
  on ropes, bars, rungs and footropes too: `setIKPose`; a rider's hips on the saddle, his hands on
  the grips and his feet on the pegs or pedals: render/riderIK.js).
- Riders on bikes (2026-11-27, the report "they look as an object put on top of the other"): done
  (sim/bikeDynamics.js `riderPoints`, render/riderIK.js, the stand-ins astride; test/riders.test.js;
  [vehicles.md](engine/vehicles.md#two-wheels-the-motorcycle-and-the-bicycle)). What is left: getting
  off is drawn only for the world's riders (render/enemies.js), not for you (your walking figure
  takes over where walk/bikeRide.js puts you) and it slides his root sideways to where the AI put him
  (ai/vehicles.js: 1.3 m out); the body leans with the bike, not more or less than it (no hanging
  off in a bend, no counter-lean on the dirt); the head is not turned up when his back is bent down
  to the bars (`reachFor`); a pillion's hands hold the rider's waist as a point, not his body; your
  own figure on a bike (render/cars.js) is the average man's (no `setBody` there).
- Facial animation beyond the faces' rig (PLAN3 BV: wrinkles, a tongue, lips by sound: see *Requested 2026-11-23*). (Ragdolls are done: the dead, the thrown, a climber's fall; physics/ragdoll.js.)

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
