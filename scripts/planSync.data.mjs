/**
 * The data scripts/planSync.mjs builds docs/plans/PLAN.md from (WP-N, 2026-12-23): the focus areas, which area each
 * item belongs to, what is left of the items that are partly done (hand-written, from their plan text), the items
 * folded in from the smaller plans and docs/TODO.md (new FEAT ids from 214), the engine page each done item is
 * described on, and the fixed sections (how a round runs, the rules, parked, decisions).
 *
 * Text is markdown as it reads in docs/plans/PLAN.md (links relative to docs/plans/).
 */

/** The focus areas, in the order PLAN.md lists them. */
export const AREAS = [
  { key: 'files', title: 'What is still made in code (code to files)',
    intro: 'The files are the source: objects, rigs, figures and scenes are library files, not code; one library object reused wherever the same kind of thing is made (the user: no duplicates, maximum reuse and uniformity). The engine side is described in [the files are the source](../engine/editor/objects-editor.md#the-files-are-the-source) and [rig files](../engine/editor/rig-files.md). The audit and inventory as of 2026-12-23: [code to files](history/code-to-files.md); the per-model notes: [model extraction](history/model-extraction.md).' },
  { key: 'people', title: 'People and crews',
    intro: 'Bodies, kit, skills, close combat, crews and groups. How they work now: [people](../engine/people/README.md). Their look (faces, skin, hair, cloth) is under [the look](#area-look).' },
  { key: 'creatures', title: 'Creatures',
    intro: 'Animals, monsters, swarms and sea life. Now: [creatures](../engine/creatures/README.md).' },
  { key: 'vehicles', title: 'Vehicles, ships and aircraft',
    intro: 'Now: [vehicles](../engine/vehicles.md). Their physics cores are under [simulation and physics](#area-sim).' },
  { key: 'world', title: 'World, terrain, water and weather',
    intro: 'Now: [world](../engine/world/README.md), [weather](../engine/weather/README.md).' },
  { key: 'sim', title: 'Simulation and physics',
    intro: 'One engine: the same thing done one way everywhere ([the audit](../engine/engine-audit.md)). Now: [sim core](../engine/sim-core.md), [physics](../engine/physics/rigid-bodies.md).' },
  { key: 'look', title: 'Rendering and the AAA look',
    intro: 'What stands between the engine and an AAA look: people (faces, skin, hair, cloth), fur and feathers, foliage, terrain, water, light, shadows, sky, the frame. Procedural first, CC0 only (decisions D1–D12 below). The gap analysis per area, the asset pipeline, the licence table and the knowledge sources are kept as reference in [the AAA plan (history)](history/AAA-plan.md); its roadmap steps A0–A15 are listed under this area. Now: [rendering](../engine/rendering/README.md).' },
  { key: 'perf', title: 'Performance, loading and streaming',
    intro: 'The aim: 30 fps at medium on the laptop, a load within 20–30 s, areas side by side without a break. Now: [costs and limits](../engine/rendering/costs-and-limits.md), [areas side by side](../engine/rendering/areas-side-by-side.md).' },
  { key: 'editor', title: 'The editor: 📦 Objects, the Rig, terrain, groups, films',
    intro: 'Now: [the editor](../engine/editor/editor.md), [📦 Objects](../engine/editor/objects-editor.md), [the Rig](../engine/editor/rig.md).' },
  { key: 'tools', title: 'The assistant, local AI and outside tools',
    intro: 'The MCP assistant and its tool groups, models and motion from photos and video, Blender, Gaea and D5. Now: [the assistant](../engine/editor/assistant.md), [local 3D generation](../engine/local-3d-generation.md).' },
  { key: 'game', title: 'Making a game: logic, screens, packaging, sound',
    intro: 'Next to Godot: the gaps that stop someone shipping a game. Now: [game logic](../engine/editor/game-logic.md), [play](../engine/editor/play.md).' },
  { key: 'showcase', title: 'Showcases and films',
    intro: 'Now: [films](../engine/editor/films.md); the showcase scripts in [docs/showcase](../showcase/).' },
  { key: 'quality', title: 'Tests, checks, saves and stability',
    intro: 'Failing tests, browser checks, scene files and saves. How to run the checks: [the round](#how-a-round-runs).' },
];

/** Which area an item belongs to. */
export const AREA_OF = {
  files: 'FEAT-177 FEAT-200 FEAT-205 FEAT-206 FEAT-220 FEAT-226 FEAT-227 ENG-128',
  people: 'FEAT-197 FEAT-198 FEAT-202 FEAT-24 FEAT-25 FEAT-27 FEAT-28 FEAT-29 FEAT-34 FEAT-36 FEAT-41 FEAT-50 FEAT-51 FEAT-53 FEAT-193 FEAT-194 FEAT-195 FEAT-196 FEAT-216 FEAT-204 FEAT-190 FEAT-191 FEAT-192',
  creatures: 'FEAT-38 FEAT-39 FEAT-215 FEAT-222 FEAT-230 FEAT-180 FEAT-208',
  vehicles: 'FEAT-2 FEAT-21 FEAT-22 FEAT-32 FEAT-40 FEAT-46 FEAT-47 FEAT-49 FEAT-100 FEAT-101 FEAT-102',
  world: 'FEAT-26 FEAT-37 FEAT-42 FEAT-48 FEAT-209 FEAT-214 FEAT-217 FEAT-218 FEAT-207',
  sim: 'FEAT-201 FEAT-30 FEAT-31 FEAT-33 FEAT-35 FEAT-157 ENG-1 ENG-2 ENG-3 ENG-4 ENG-16 ENG-17 ENG-18 ENG-134 ENG-135 ENG-136 ENG-137 FEAT-203 FEAT-23 ENG-130 ENG-131 ENG-132 ENG-133',
  look: 'FEAT-156 ENG-19 AAA-1 AAA-2 AAA-3 AAA-4 AAA-5 AAA-6 AAA-7 AAA-8 AAA-9 AAA-10 AAA-11 AAA-12 AAA-13 AAA-14 AAA-15 AAA-16 AAA-17 AAA-18 AAA-19 AAA-20 AAA-21 AAA-22 AAA-23 AAA-24',
  perf: 'FEAT-210 ENG-5 ENG-7 ENG-8 ENG-9 ENG-10 ENG-11 ENG-12 ENG-14 ENG-15 ENG-80 ENG-81 ENG-82 ENG-90 ENG-91 ENG-92 ENG-93 ENG-94 ENG-95 ENG-96 ENG-120 ENG-121 ENG-122 ENG-123 ENG-124 ENG-125 ENG-126 ENG-6 ENG-13 ENG-127 FEAT-45',
  editor: 'FEAT-8 FEAT-9 FEAT-13 FEAT-14 FEAT-15 FEAT-16 FEAT-17 FEAT-70 FEAT-71 FEAT-110 FEAT-111 FEAT-112 FEAT-113 FEAT-145 FEAT-146 FEAT-147 FEAT-148 FEAT-149 FEAT-150 FEAT-151 FEAT-167 FEAT-168 FEAT-211 FEAT-212 FEAT-213 FEAT-221 FEAT-228 FEAT-229 FEAT-170 FEAT-171 FEAT-172 FEAT-173 FEAT-174 FEAT-175 FEAT-176 FEAT-178 FEAT-179 FEAT-181 FEAT-199 FEAT-5 FEAT-55 FEAT-56 FEAT-57 FEAT-58 FEAT-59 FEAT-143 FEAT-144 FEAT-165 FEAT-169 FEAT-232',
  tools: 'FEAT-3 FEAT-4 FEAT-6 FEAT-7 FEAT-131 FEAT-160 FEAT-161 FEAT-162 FEAT-140 FEAT-141 FEAT-142 FEAT-163 FEAT-164 FEAT-166 FEAT-60 FEAT-130 FEAT-132 FEAT-133',
  game: 'FEAT-152 FEAT-153 FEAT-154 FEAT-155 FEAT-18 FEAT-43 FEAT-44 FEAT-12 FEAT-224 FEAT-225',
  showcase: 'FEAT-10 FEAT-11 FEAT-19 FEAT-20 FEAT-52',
  quality: 'ENG-20 ENG-21 ENG-22 ENG-23 ENG-24 ENG-25 FEAT-219 FEAT-223 FEAT-231',
};

/** Items kept out of the areas: parked by the user (listed under "Parked"). */
export const PARKED = ['FEAT-1'];

/**
 * A second item that reused an id: its new id. Keyed by the old id and the start of its title.
 */
export const RENUMBER = [{ id: 'FEAT-197', title: 'A big mudflow as a force', to: 'FEAT-214' }];

/**
 * Items whose status line says more is done than "open": what is LEFT (shown in PLAN.md), and optionally what was
 * DONE (one line for history/done-items.md; else taken from the plan text). `src` is the start of the item's plan
 * text when this was written: planSync warns when the item's text has changed since, so the left part is re-read.
 * `status: 'done'` moves an item whose left part is carried by other items to the history only.
 */
export const LEFT = {
  'FEAT-177': { left: 'Every object the 📦 Objects list shows and every rig the Rig lists is a file (`codeObjects --check`: 782 files, none made by code; WP-E made the motor launch, the swarms\' shapes and the drone camp\'s bastions and tents files). **Left in code:** the apes\' and monkeys\' fur (instanced shells in render/apes.js: a .glb does not carry it and 📦 Objects has no groom for library objects), the human base figure (operator/rig.js needs the Rig\'s sculpt assets in the browser; the Rig exports him as .glb, operator/figureGlb.js) and the scene-sized places (castle, great hall …: voxel scenes, not objects). The world\'s own builders are FEAT-200\'s.' },
  'FEAT-197': {},
  'FEAT-198': { left: 'The kit is worn as library objects at the rig\'s attach points (GU; WP-D: cloaks, mantle, surcoat, tabard, hood, the military helmet and the pack). **Left:** the balaclava and masks, three footwear kinds, the scabbard, the crutch, the banner cloth and the crossbow string as library objects; the looks\' jewellery apart from the kit.' },
  'FEAT-200': { left: 'Done domain by domain (GW the ships and the sea, GX vehicles and aircraft, GY creatures, GZ props, HN the kit and the code-made objects, WP-E the camp, motor launch and swarms, WP-L 23 render files read through render/fileShapes.js). **Left:** (a) the kit\'s shields, armour, the cloth over it, footwear, helmets, masks and scabbard drawn by kitGear from code; rig.js setSword\'s blades; ai/agentKit.js\'s data as the objects\' entries (needs [FEAT-226](#feat-226)); (b) **src/models**: 80 of 176 files still lay shape prims in code (the most: catacombs, carrier, waterWorks, hallway, spaceship, seaColossus, militaryBase, car, clothWorks, cryptChapel, shipSection, port, fairground, surveillance, frigate …; the places among them are FEAT-205 (c)): each kind gets the brazier\'s treatment (a maker script from the old builder, `--check` on its voxels, the builder deleted); the drone camp\'s small prims (desk, pads, mast foot, jammers, panel, lamp poles, sandbags); the 18 voxel models; (c) **src/render**: 164 of 254 files still make three.js geometry (church 37, enemies 30, props 21, campPower 16, waterworks 14, doors 13, cityLife 12 …); WP-L made files of the city\'s street furniture and roof plant, the routes\' props (reusing the city\'s), the ossuary\'s bones, the jet pilot, the frigate crew\'s tools and the helicopter\'s weapons (scripts/makeRenderFiles.mjs, read through render/fileShapes.js). Next candidates: enemies (the soldier as a posed figure, the biggest left), cityLife\'s stop posts and signs, torches, loose (sacks), markers, the rails\' sleepers and clips; parametric shapes and drawing aids stay code (props.js masts and radars, doors.js hardware, the waterworks\' wheel, the church tied to its voxels); (d) the frigates and the pirate (the hull over its voxels, rig, sails, flags), the boats\' and the submarine\'s hulls (a hull format agreed with the frigate\'s), the shipyard and docks, the carrier\'s jet and below deck; (e) the big four of [model extraction](history/model-extraction.md#1-the-four-big-ones-start-here): the port\'s 10 models, the rowing boat (the hull format), the catacombs (a decision: fixed files or seeded layout rules), the furniture pieces (FEAT-226); (f) the world\'s trees and props still drawn by their old builders although their files exist (the sim reads their prims: a domain moves in three steps, sim reads the file, renderer draws it, builder deleted); fire behaviour compared beyond the crate. Trees, plants and the climbing rock stay procedural (the user\'s decision).' },
  'FEAT-201': { left: 'Done: the format, the engine and the Rig\'s Forces (GV); the dragon\'s walls, strikes and kicks, the cranes\' lifts, the boar\'s gore, the kraken\'s grip, the vehicles\' rams and the flyers\' lift on the Rig moved onto rig files. **Left:** the martial arts\' moments and speeds read by the AI from human.rig.json (a lazy read: the rig files load after ai/closeCombat.js spreads its table); a contact\'s pressure as a tear load on sails, cloth and skins (GN, FF); the flyers\' lift in the world\'s own flight (only the Rig\'s stage uses it).' },
  'FEAT-202': { left: 'Done for the human (HA: digits, toes and working muscles by the LOD, the grip solved on the held mesh and warmed at load; [body](../engine/people/body.md#digits-working-muscles-and-the-lod-per-joint)). **Left:** the other kinds\' rigs (creatures, a three-fingered alien, a robot\'s gripper): their digits, muscles and per-bone `lod` in their own rig files, each in its domain.' },
  'FEAT-205': { left: '(a), (b), (d) and most of (e) done in HE: the scenes read their files, the films are data with one director in cinema/, the place builders and src/scenarios.js are deleted. **Left:** (c) land as data (the Fantasy island\'s `LANDS` as a heightmap the sea, ship and voyage code sample), the railway as scene objects, page scenes (camp.html); (e)(3) the submarine\'s and the frigate\'s layouts as files (sub/subLayout.js `SUB`, ship/frigateLayout.js); (e)(8) the city generator\'s rules into a data file and the generated city saved into the scene (a city placed in the editor still runs the generator); (e)(9) check that harbour/terminal.js holds no layout of its own; the library\'s story and group examples still made from code; Port City\'s place frames stored twice (the city\'s height 29 in the scene, 32 in the coast file: one source); two leftover flag checks. src/models\' shapes are FEAT-200\'s.' },
  'FEAT-206': { left: 'Done in HH and the domain passes: `tuning` (grouped keys `\'<group>.<key>\'`), the rig index, `layout`, routines (R4) and munitions (R5); the frigate\'s, submarine\'s, torpedo\'s, kraken\'s, train\'s, tank\'s, helicopter\'s, bikes\', launchers\', catapult\'s, dragon\'s, phoenix\'s, volcano\'s, drawbridge\'s, feast\'s, smithy\'s, cenote\'s and climbing gym\'s tables in rig files ([tuning](../engine/editor/rig-files.md#tuning-a-kinds-numbers)). **Left:** the rounds, rockets and missiles as munitions (their lumped drag wants a reader that flies the same), the SUV\'s and small tools\' tables; the ships\' nations, the submarine\'s layout sizes, drills and the shipyard\'s routine; the fairground\'s routine (its numbers inline) and the smithy\'s `WEAPONS` list; routines beyond the volcano\'s; the rig actions the furniture and the catacombs need (move an agent, seat him, light or heat a thing) and the portal, seat and heater points in the layout (the user\'s decision: a kind\'s behaviour goes through its rig file\'s events).' },
  'FEAT-211': { left: 'Done: `setObjectPieces { use }` sets a piece\'s rig use, `getObject` lists each piece\'s use and rig, `objectRig` reads the rig its pieces make. **Left:** a `head` hint in `proposePieces` (head, face, skull tagged `head` beside the creature part); assistant tools to save the prepared rig file and make its group (today only the Objects panel\'s buttons do that); the split proposal showing what work each piece starts (styling, animation).' },
  'FEAT-213': { left: 'Done: src/objects/headFace.js (a head piece found, a simple jaw, lids and eyes rig when the mesh has no morph targets, kept on the entry) and the Head section in 📦 Objects (make the face, an expression, a speech line and a track). **Left:** lip sync driven by audio from a recorded line (a WAV or a Voicebox line → visemes; Rhubarb Lip Sync, MIT, is the noted option → `jawOpen` and the mouth shapes); the `head`, eyes and teeth tags in the split proposal (with FEAT-211); the test asked: a head piece plays a tracked video\'s and a recorded line\'s speech, with and without morph targets, saved with the object.' },
  'FEAT-3': { left: 'Done: a clip made from a video in the Rig (MediaPipe Pose Landmarker, retargeted to the rig; [the Rig: animations](../engine/editor/rig.md#animations)). **Left** (check against the page before starting): foot contacts locked to the ground and smoothing as asked, the clip edited in the animation editor like any, and the retargeting shared with a BVH import (AAA roadmap A10).' },
  'FEAT-4': { left: 'Done: a photo to a textured model by TRELLIS.2 through trellis.cpp on the laptop\'s GPU, in 📦 Objects ([local 3D generation](../engine/local-3d-generation.md)); a person from it rigged (FEAT-166). **Left:** a model from a text description (a text-to-image model first, its licence to check); the automatic rig for animals and vehicles from a generated mesh; the assistant\'s tool that runs it, each step reviewed by the user; the asset\'s licence and source recorded.' },
  'FEAT-59': { status: 'done', done: 'GE: material layers, the pattern on the Objects stage, edge bevels, the loop cut slid by the mouse, knife, bridge, the edge loop across corners, the ghost on one axis, a slot\'s own tiling, roughness + metalness packed. Its rest is FEAT-110 … FEAT-113.' },
  'FEAT-132': { status: 'done', done: 'GH: scripts/toolTokens.mjs (and `mcp-server.mjs --sizes --ollama <model>`) measures a tool group in the model\'s own tokens through Ollama\'s `prompt_eval_count`; tested against a mocked Ollama. The real numbers are FEAT-160 (a machine with Ollama).' },
  'FEAT-166': { left: 'Done: the fit, the photo\'s joints lifted onto the mesh, the skin by bone segments, one "🧍 Rig as a person" path (from the photo\'s pose this session, else the 3D model; the photo never saved), the Rig\'s clips on it ([kinds of rig](../engine/editor/objects-rigging.md#kinds-of-rig-on-an-entry)). **Left:** the person as an agent in the world (his body the object, as an animal\'s is); hand and finger bones on it; clips beyond the Rig\'s built-in ones.' },
  'FEAT-152': { left: 'Done: rules and scripts saved with the scene, the assistant\'s `logic` tools, scripts in a Web Worker with a per-scene time limit, the Game logic pane with the rules as node graphs on a reusable widget (src/ui/nodeGraph.js) ([game logic](../engine/editor/game-logic.md)). **Left:** the behaviour-tree editor (on src/ui/nodeGraph.js) and a debug view of the AI\'s decisions; scripts on library objects (saved in their files, not only the scene\'s); a browser check of the pane and the graph (drag, wire, the palette, an endless loop shown stopped).' },
  'ENG-5': { left: 'GC measured five scenes and cut `structure()`\'s scan ([step and frame times](../engine/rendering/costs-and-limits.md#step-and-frame-times)). The rest is ENG-90 … ENG-95 (draw submission, the Port city\'s frame, rescueTeam\'s scans, the figures\' program, dunes\' uploads, the GPU air\'s merge); this item stays as the goal they serve: 30 fps at medium on the laptop, measured again when they are done.' },
  'ENG-6': { status: 'done', done: 'GC: windowEntry\'s load 42.5 → 24 s cold, 31 → 20 s warm, the figures\' stand-in; the rest is ENG-93 and ENG-96.' },
  'ENG-13': { status: 'done', done: 'FS, FU, GF: the places built ahead in the worker in the right order, the crossing\'s work made ahead or kept, the Fantasy isle\'s gaps walked, a car driven over a border, a neighbour city\'s life within budget, edges open from every area. Its rest is ENG-120 … ENG-126.' },
  'ENG-81': { left: 'Done (GK, GL): the drape, the flesh basis and a groom\'s hair in workers, a weapon\'s clips baked on first play, the body\'s parts spread over frames (the longest frames 16.4 s → 0.55 s). **Left:** the placing frame itself (the rebuild, ENG-80, ~0.45 s) and a program used before its compile is done (`getProgramInfoLog` at its first draw, up to ~0.55 s now and then).' },
  'ENG-90': { left: 'Done (GK): the carrier deck\'s jets, the drone camp, the solar rails, the cables and the deck\'s fittings merged by material: 1 415 → 959 draws. **Left:** the deck\'s jets still ~13 draws each (200), the surface\'s chunks (52, and 83 into the shadow), the camp\'s small props on the root (~90), the cars\' and boats\' parts into the shadow (~45), sea life (42), the figures (~150).' },
  'ENG-121': { left: 'After GF and GL the worst frame within 1.5 s of a crossing is 2.1–4.5 × the median (was 7–10 ×; the surface now meshed within 12 ms a frame in play). Not yet twice a frame. **Left:** a program used before its compile is done (up to 370 ms in the shadow pass, 330 in the main), ~1 000 `bufferSubData` uploads in one frame; the next steps: a warm draw of what is made ahead into a 1×1 target, and the grass\'s first scan made with its trees in prepareWorld.' },
  'ENG-122': { left: 'After GF the crossing\'s own work is 22–69 ms (was 91–1269); GL keeps a float\'s rest and tuning, so a boat put on the water again costs nothing. **Left:** the first time a boat\'s spec is put on the water (40–150 ms), the new area\'s first draws and its people\'s first figures; the page\'s frame alone is 50–350 ms on the laptop.' },
  'ENG-15': { left: 'Heat, air, smoke and water with WebGPU compute, the CPU kept as the fallback. Marked "in progress" in the old list with no branch named: what exists is in [GPU solvers](../engine/rendering/gpu-solvers.md). Goes with AAA roadmap A15 and decision D12 (after A1–A9).' },
  'ENG-16': { left: 'One rigid-body core for vehicles, debris, props and ragdolls. Marked "in progress" in the old list with no branch named; what exists: [rigid bodies](../engine/physics/rigid-bodies.md). With ENG-17 and ENG-135.' },
  'ENG-134': { left: 'Done (GN): the ram\'s and the bed\'s laws, the frame ragdolls, no sim/ → ship/ imports ([the ship on the engine](../engine/physics/floating.md#the-ship-on-the-engine)). **Left:** the hulls as PhysicsWorld bodies and the links as DistanceJoints (with ENG-135).' },
  'AAA-1': {}, 'AAA-2': {}, 'AAA-4': {}, 'AAA-9': {},
};

/** Where each done (or partly done) item's result is described now, under docs/engine/. */
export const DOC = {
  'FEAT-170': 'editor/rig.md#the-workbench-one-way-for-every-kind', 'FEAT-171': 'editor/rig.md#animations',
  'FEAT-172': 'editor/rig.md#hit-zones', 'FEAT-173': 'editor/rig.md#view', 'FEAT-174': 'editor/rig.md#hit-it',
  'FEAT-175': 'editor/rig-files.md#skeleton-ik-and-weights', 'FEAT-176': 'editor/rig-files.md#joints',
  'FEAT-177': 'editor/objects-editor.md#the-files-are-the-source', 'FEAT-178': 'editor/rig.md#view',
  'FEAT-179': 'editor/rig.md#physics--environment', 'FEAT-180': 'people/hair-and-faces.md#grooming-hair-and-a-creatures-coat',
  'FEAT-181': 'editor/objects-rigging.md#parts-for-rigging', 'FEAT-197': 'people/weather-and-harm.md#traces-up-close',
  'FEAT-198': 'people/clothes-and-kit.md#worn-objects-at-attach-points', 'FEAT-199': 'editor/objects-editor.md#lod-levels-of-detail',
  'FEAT-200': 'editor/objects-editor.md#the-files-are-the-source', 'FEAT-201': 'physics/rig-forces.md#on-it-now',
  'FEAT-202': 'people/body.md#digits-working-muscles-and-the-lod-per-joint', 'FEAT-203': 'physics/rigid-bodies.md#a-ragdoll-is-the-rig-files',
  'FEAT-204': 'people/clothes-and-kit.md#garments-of-other-figures', 'FEAT-205': 'editor/projects-and-files.md#the-files-are-the-source',
  'FEAT-206': 'editor/rig-files.md#tuning-a-kinds-numbers', 'FEAT-211': 'editor/assistant.md#the--objects-tools',
  'FEAT-213': 'editor/objects-editor.md#hair-and-head', 'FEAT-207': 'editor/terrain-tools.md#a-reef-painted-under-water',
  'FEAT-208': 'editor/rig.md#-keys-any-creatures-moves-by-keys-and-ik', 'FEAT-3': 'editor/rig.md#animations',
  'FEAT-4': 'local-3d-generation.md#a-photo-to-a-3d-model-trellis2-through-trelliscpp',
  'FEAT-5': 'editor/projects-and-files.md#library-files-an-agent-a-group-an-object-a-story-as-a-file',
  'FEAT-55': 'editor/editor.md#panes-hidden-and-reinstated', 'FEAT-56': 'editor/objects-editor.md#the-stage',
  'FEAT-59': 'editor/objects-editor.md#materials', 'FEAT-60': 'editor/assistant.md#the--objects-tools',
  'FEAT-130': 'editor/assistant.md#the-tools-by-group', 'FEAT-132': 'editor/assistant.md#setting-it-up',
  'FEAT-133': 'editor/assistant.md#the-tools-by-group', 'FEAT-165': 'editor/objects-rigging.md#the-motion-map-and-a-mapped-object-in-the-rig',
  'FEAT-166': 'editor/objects-rigging.md#kinds-of-rig-on-an-entry', 'FEAT-169': 'editor/objects-rigging.md#the-motion-map-and-a-mapped-object-in-the-rig',
  'FEAT-143': 'editor/objects-editor.md#modifiers', 'FEAT-144': 'editor/objects-editor.md#model-shape-booleans-remesh',
  'FEAT-152': 'editor/game-logic.md', 'FEAT-232': 'editor/groups.md#a-place-in-the-world-home-and-patrol-areas', 'FEAT-23': 'physics/lines-cloth-and-soft-bodies.md#a-tear-that-widens',
  'FEAT-57': 'editor/editor.md#panes-resized-and-moved', 'FEAT-58': 'editor/story.md#the-board-menus-keys-zoom-and-pan',
  'FEAT-190': 'people/squad-tactics.md#crews-at-stations-on-a-moving-object', 'FEAT-191': 'people/squad-tactics.md#crews-at-stations-on-a-moving-object',
  'FEAT-192': 'people/squad-tactics.md#crews-at-stations-on-a-moving-object', 'FEAT-45': 'rendering/world-surface.md#an-edit-keeps-the-surface',
  'ENG-5': 'rendering/costs-and-limits.md#step-and-frame-times', 'ENG-6': 'rendering/costs-and-limits.md#the-load-time',
  'ENG-81': 'people/clothes-and-kit.md#the-drape', 'ENG-90': 'rendering/draw-calls-and-culling.md#draw-calls-what-a-frame-costs-the-cpu',
  'ENG-13': 'world/places-and-zones.md#made-ahead', 'ENG-121': 'rendering/areas-side-by-side.md#the-crossing',
  'ENG-122': 'rendering/areas-side-by-side.md#the-crossing', 'ENG-15': 'rendering/gpu-solvers.md#how-it-is-built',
  'ENG-16': 'physics/rigid-bodies.md#rigid-body-physics-srcphysics', 'ENG-130': 'physics/floating.md#the-ship-on-the-engine',
  'ENG-131': 'physics/floating.md#the-ship-on-the-engine', 'ENG-132': 'physics/floating.md#the-ship-on-the-engine',
  'ENG-133': 'physics/floating.md#the-ship-on-the-engine', 'ENG-134': 'physics/floating.md#the-ship-on-the-engine',
  'ENG-127': 'editor/objects-editor.md#the-library-in-folders', 'ENG-128': 'editor/rig-files.md#how-rig-files-are-found-and-read',
  'AAA-1': 'people/hair-and-faces.md#face-sculpt', 'AAA-2': 'people/hair-and-faces.md#skin-and-goosebumps',
  'AAA-4': 'people/clothes-and-kit.md#on-the-figure', 'AAA-9': 'people/clothes-and-kit.md#the-drape',
};

/**
 * Items folded in from the smaller plans and docs/TODO.md, and what the done items left (new ids from FEAT-214;
 * FEAT-214 is the renumbered second FEAT-197). `from` says where each came from.
 */
export const EXTRA = [
  { id: 'FEAT-215', pri: 'P0', size: 'M', title: 'The deer\'s animation looks like two overlapping deer', from: 'docs/TODO.md, 2026-12-22',
    text: 'The user, 2026-12-22: the rigged deer\'s animation (as in the wildlife scenes) looks like two deer drawn over each other. Find whether two figures (the old coded one and the rigged figure file, or two levels of detail) are drawn at once, or the skinning doubles a part, and fix it in the creature\'s rig or figure file ([creatures posed through their rigs](../engine/editor/rig.md#-keys-any-creatures-moves-by-keys-and-ik)).' },
  { id: 'FEAT-216', pri: 'P0', size: 'M', title: 'Shooting a bow: the bow is not taken and the string not drawn', from: 'docs/TODO.md, 2026-12-22',
    text: 'The user, 2026-12-22, in the pet yard: the archer\'s shooting animation does not take the bow in hand and does not draw the string ("etc."). The clip, the bow\'s grip and the string\'s pull (the bow\'s rig file, the hand\'s grip: FEAT-202) to be made to match; the arrow leaves from the drawn string ([combat and weapons](../engine/people/combat-and-weapons.md)).' },
  { id: 'FEAT-217', pri: 'P0', size: 'M', title: 'Tree growth capped in height, and floating trees', from: 'docs/TODO.md, 2026-12-22',
    text: 'The user, 2026-12-22: trees seem capped in height as they grow, and growth sometimes leaves a tree floating above the ground (as in the wildlife scene). The tree\'s growth, its base\'s height on the terrain as it grows and after a terrain edit, to be fixed ([trees](../engine/world/terrain-and-vegetation.md)).' },
  { id: 'FEAT-218', pri: 'P0', size: 'M', title: 'Trails and ground marks the same for everything that moves', from: 'docs/TODO.md, 2026-12-22',
    text: 'The user, 2026-12-22: trail logic is not one across scenes. In the freezing-morning scene the driver and the cars leave snow-packed footprints that look like a trail but are not ground marks; in motocross the dust roosts look like trails. Every moving thing (people, animals, wheels, tracks) stamps the one ground-marks system consistently ([ground marks and dust](../engine/rendering/ground-marks-and-dust.md)); the effects (roost, spray) stay effects.' },
  { id: 'FEAT-219', pri: 'P1', size: 'M', title: 'The tests that fail on main', from: 'leftover-plan §1 and next-agents "How to run a round" (2026-12-23)',
    text: 'Known failures on main (compare a round\'s run against these): `test/heliTreeFall.test.js`, the rocket test (0 branches snapped: the helicopter hovers 20 m over an 11 m oak, so the man\'s fall misses every limb; the story\'s choice — where he falls, the tree, what a hard landing breaks — and the blades\' assertion are open, PLAN3 HJ); `test/lines.test.js` cost (1.9 ms against a 1.5 ms budget, flaky); `test/krakenPrey.test.js` (flaky, the arms\' margin 1.12 m against a 1.0 m bound); the route-network tests (`test/routeNet.test.js` 70–84) and the assistant tool-group tests (the user\'s route work: `waypointProps`, `listWaypointProps`, `bakeWaypointProps`, `bakeRouteProps`, `proceduralPropsAtWaypoint` in no tool group, and `_routeNet` written into the scene seen by the read-only check); `objectParts` over its tool budget (3446 > 3150); `assistantScripts:64`, `frigateDrawingGolden`, the helicopter crash story (60), `renderCore` (no `src/intro`). `scenes` and `vehiclePerf` are timing-sensitive: rerun them alone before calling them failures.' },
  { id: 'FEAT-220', pri: 'P2', size: 'M', title: 'The city\'s files: size, speed and the generator', from: 'leftover-plan §5',
    text: 'The city\'s building files total 15.8 MB (reduce); Port City\'s scene file grew to 2.25 MB because each building\'s furniture is stored twice; city zones build 1.6 × slower from files once cached; the houses\' 0.2 m inner walls are lost at that voxel size; a city placed in the editor still runs the generator (with FEAT-205 (e)(8)).' },
  { id: 'FEAT-226', pri: 'P1', size: 'M', title: 'A synchronous file reader for the simulation', from: 'model-extraction "Blockers", leftover-plan §2',
    text: 'The simulation reads some kinds\' data while it builds a world (the furniture pieces\' rigid-body data in sim/furniture.js, city/furnish.js, models/buildingFile.js, voxelizer.js, voyage.js; the kit\'s data figures use, ai/agentKit.js) and cannot wait for a file. A reader that has the files in before the build (or a build that waits) unblocks moving `models/furniturePieces.js` and agentKit\'s tables into their library files (FEAT-200 (a), (e)).' },
  { id: 'FEAT-227', pri: 'P1', size: 'M', title: 'A file\'s parameter list read by the editor and the assistant', from: 'code-to-files decisions of 2026-12-19, model-extraction "Blockers"',
    text: 'The user\'s decision: geometry from parameters is computed once by the editor or a maker script and stored as an object file that keeps its parameters\' values; the parameter list belongs to the file. Today the editor\'s parameter panel and the assistant read `MODELS[type].params` in code, so an object from a file gets no controls. Read `params` from the file (names, values, ranges, labels), a shape parameter making a new file and a pose parameter moving parts through the layout or the rig\'s joints; per-placement parameters and seeds kept in the scene (the crane\'s pose params are not yet in its file).' },
  { id: 'FEAT-221', pri: 'P3', size: 'M', title: 'The climbing rock as a surface tool in the editor', from: 'leftover-plan §3',
    text: 'The climbing rock and its gym walls are a generated region of the library object `nature/rocks/climb-rock` (`gen: { kind: \'climbFace\' }`, src/objects/procedural.js). Wanted: a surface tool in the editor that lays such a face on a slope or wall (not started).' },
  { id: 'FEAT-222', pri: 'P3', size: 'S', title: 'The kraken\'s shadow does not follow the curl squeeze', from: 'leftover-plan §6',
    text: 'The kraken\'s shadow keeps its arms\' rest shape while the arms curl and squeeze ([sea creatures](../engine/creatures/sea-creatures.md)).' },
  { id: 'FEAT-223', pri: 'P1', size: 'S', title: 'The reef and the harbour report ready before their files are in', from: 'leftover-plan §6; the user asked on 2026-12-23 to fix it',
    text: 'The scene\'s readiness (kept once reached) read `files: false` after it. 2026-12-23, WP-M: the files status names what it waits on (`fire.sceneReady().filesWaiting`, src/main.js figuresStatus); a figure whose file failed stays given up on while it is asked again (objects/figureCache.js: it went back to coming every 5 s, test/partFigures.test.js); a cetacean\'s failed look asked again after 5 s, not every frame. In node every term of both scenes settles with nothing failing (the reef probed with its near life laid). The browser check after that (plan-humans-world, 38–42 s a scene, no page errors, no 404s) still read `files: false`: the reef waiting on `cetaceans` and `seaLife`, the harbour on `seaLife`. Those are the sea figures (creatures/sea/fish, sea-creatures: figure.glb) and the dolphin\'s and whale\'s looks (fileModel), the reads only a page makes: node reads the disk at once and never asks this browser\'s 📦 library (IndexedDB) for its copy. Likely cause, not yet seen in the browser: that lookup not answering (the store busy or stalled, the project library loading about 850 entries into it at start), with nothing to time it out. 2026-12-23, WP-M: the lookup waited on at most `STORE_WAIT_MS` (3 s, src/render/fileModels.js), then the project\'s file read (a warning says so); the files status also names what each waiting term waits on: `fire.sceneReady().filesPending` (each figure asked for and not in, each cetacean look and its stage, each file read out and its stage: `store` the 📦 library asked, `fetch` the project\'s file; seconds out). Tests: test/fileModels.test.js (a stalled store: the project\'s file), test/partFigures.test.js. The next browser check named them: the fish figure and the dolphin\'s look asked for about 1 s before the reading, 30 s in. That was a first request, not a stall or a loop: the sea life\'s files were asked for only once its life was laid out, the reef\'s near-only area when the eye comes near it, the harbour\'s on the sim\'s first step. Until then the terms said ready, and the scene\'s readiness latched before them. Fix (WP-M, 2026-12-23): `seaFilesWanted(world)` (src/models/seaLife.js) reads what the world\'s sea areas will lay out, and render/seaLife.js and render/cetaceans.js `filesReady` ask for and wait on those files from the start; each file is still read once (test/seaLife.test.js). Left: the browser check of both scenes, `files` true.' },
  { id: 'FEAT-224', pri: 'P3', size: 'S', title: 'Ride layouts: a test, and the car\'s indicators and fog lights checked', from: 'leftover-plan §8',
    text: 'The 🚗 Vehicles page (src/editor/vehiclePage.js: HUD layout and button mappings per vehicle, `fireSim.rideLayouts`) is in; left: a ride-layout test; the car\'s direction indicators and fog lights (added 2026-12-21) checked in a browser, and considered: indicators that cancel themselves, front and rear fog toggles, beams for the fog lights.' },
  { id: 'FEAT-225', pri: 'P2', size: 'M', title: 'The player\'s weapons on the HUD', from: 'leftover-plan §9',
    text: 'The player\'s current weapon and its ammunition on the HUD; a weapon list to switch from (keys 1…n and on-screen buttons); reload state and ammo per weapon carried; a HUD layout entry for the player like the vehicles\' (align, bottom, size, colours; `fireSim.playerHud`); the editor page lists the weapons, maps keys per weapon and previews the HUD; rides and the walk read the mapped keys and the HUD style.' },
  { id: 'FEAT-228', pri: 'P3', size: 'S', title: 'What the Rig\'s done items left', from: 'the "Left" notes of FEAT-165, 171, 172, 176 (done)',
    text: 'A vehicle\'s joints keyed on a timeline (Skeleton & IK sets them, its acts are its clips; FEAT-171); a hit zone the user adds on the dragon, the phoenix or a vehicle is hit on the Rig but not yet in a scene\'s own ray tests (FEAT-172); the Rig\'s handles drag a rig file\'s joints through Skeleton & IK, not back into the object\'s `motion.rig` (FEAT-165); the canoe\'s paddle still in code (FEAT-176).' },
  { id: 'FEAT-229', pri: 'P3', size: 'S', title: 'What the modifier stack and the remesh left', from: 'the "Left" notes of FEAT-143, FEAT-144 (done)',
    text: 'Displace by a picked image (only the object\'s own texture now); a remesh carrying over the source\'s normal map, keeping sharp edges on a voxel base, and a pieces\' remap undone with the mesh.' },
  { id: 'FEAT-230', pri: 'P3', size: 'S', title: 'Swarms: an assistant tool, fireflies', from: 'leftover-plan §6, FEAT-208\'s "Left"',
    text: 'The Terrain mode\'s 🦋 Swarm brush paints insects and fish schools (models/swarmPaint.js, render/swarms.js; one GPU fish system since WP-J). Left: an assistant tool to paint swarm regions; fireflies.' },
  { id: 'FEAT-231', pri: 'P1', size: 'S', title: 'Browser checks of the 2026-12-23 round', from: 'the round\'s reports (next-agents, features plan)',
    text: 'Seen in node only so far, to be checked in a browser on the laptop: the Game logic pane and the rule graph (drag, wire, palette; an endless loop shown stopped while the game goes on; FEAT-152); the reef\'s draw calls and GPU ms with its fish, above and below, and the swarms scattering (FEAT-207); the wet traces\' third pass (FEAT-197); the creature stand-in\'s name in the Rig\'s side panel; the worn garments and gear of WP-D against screenshots of before; the Rig\'s flyer camera (FEAT-178).' },
  { id: 'FEAT-232', pri: 'P2', size: 'M', title: 'A group\'s home as a place in the world, one area kind for agents', from: 'the user, 2026-12-23 (the Groups editor\'s home area)',
    text: 'Today a group\'s home area (a radius or a polygon, src/groups/panel.js, used by ai/groupBehaviour.js: a flock\'s wander targets, a herd\'s goal, a leader\'s wandering) is in the group\'s own frame and moves with it; a squad\'s or guard post\'s patrol area (editor/patrolPanel.js) is a second polygon in the object\'s frame; the terrain\'s ◩ Areas are places in the world no agent uses. To do: a placed group\'s home can name an area of the scene (drawn or picked with the terrain editor\'s Areas tool, shared by several groups); a group not linked keeps its template\'s radius or polygon round where it stands; a patrol can keep to a named area the same way (one area kind for agents, no duplicate code); the Groups editor and the placed group\'s properties: "Home: round it / a place in the world" listing the scene\'s areas; an assistant tool parameter for it; saved with the scene; tests. 2026-12-23, Done (WP-P): src/ai/placeAreas.js, one area kind and one resolver for agents: the `homeArea` param (a terrain ◩ area\'s id or name) on squads, guard posts, camp patrols and placed groups, the Groups editor\'s `home.area`; resolved in world coordinates when the world is built (a patrol keeps to the place, or a drawn path takes it as its zone; a group\'s herd and animals pick their goals in it; the ▶ Preview takes a world home); areas get ids, + Place (an area that changes nothing of the ground); Home in the Groups editor and in Edit world\'s Patrol folder with ◩ New place, the linked place drawn; `placeGroup { home }`; tests (test/placeAreas.test.js). **Left:** the apes\' troop, a fish school and a pack\'s dogs still keep to a range round where they stand; birds in flight a circle of the place\'s middle and reach; the Groups stage does not draw a linked place; a browser check of the Home row, ◩ New place and the green outline.' },
];

/** The roadmap of the look (from the AAA plan, section 4): the steps still open, in its order. */
export const ROADMAP = [
  ['A0', 'S', 'The look bench and credits: fixed cameras for the teaser\'s shots, the Rig close-ups and three outdoor scenes, shot at every tier before and after each step; a Poly Haven HDRI studio for the Rig; assets/CREDITS.md as a plain list of CC0 sources'],
  ['A2', 'M–L', 'Temporal AA, velocity, upscaling (TAA with clipping and a reactive mask, RCAS, TAAU on medium/low)'],
  ['A3', 'M', 'Garments: no clipping, real fabrics (CC0 Poly Haven / ambientCG); seams, sheen, boots in the Rig — partly done in GJ/GM (AAA-4, AAA-9)'],
  ['A4', 'L', 'Voxel irradiance probes (GI), specular occlusion'],
  ['A5', 'L', 'A head of real proportions (ICT-FaceKit, MIT; MakeHuman CC0 eyes, teeth, brows, lashes)'],
  ['A6', 'M', 'Skin and eyes (procedural pores and wrinkles; SSS from the paper; the eye shader) — partly done in GJ (AAA-2)'],
  ['A7', 'L', 'Hair cards from the groom (MakeHuman Hair 01, CC0, and our own)'],
  ['A8', 'M', 'The model pipeline: optimisation in JS; textures stay PNG/JPG/WebP (no KTX2, decision with D7)'],
  ['A9', 'L', 'Grass and crowns (CC0 or procedural leaf atlases, impostors)'],
  ['A10', 'L', 'Motion matching over our own clips, foot locking, a BVH import (no mocap data: D9); MediaPipe face capture in the Rig'],
  ['A11', 'M', 'Terrain to the horizon; one small-water shader'],
  ['A12', 'M', 'Shadows: cascades, PCSS near, contact shadows'],
  ['A13', 'M', 'Sky with aerial perspective; buildings\' trim and interior-mapped windows'],
  ['A14', 'M', 'Feathers and fur as coats'],
  ['A15', 'XL', 'WebGPU/TSL materials, with the GPU grid solvers (ENG-15); after A1–A9 (D12)'],
];

/** The parked items and what waits for the user or for hardware. */
export const PARKED_TEXT = [
  '**The body point-picking bug**: waiting for the user\'s steps to reproduce it.',
  '**The Ollama orchestrator\'s Python tests** (`ollama-manage-mcp/tests/`, WP-I): to run on the stronger PC (no Python on the laptop).',
  '**Measurements that need other hardware**: tool sizes in Qwen3 Coder\'s tokens ([FEAT-160](#feat-160), a machine with Ollama); high and ultra on a discrete GPU ([ENG-25](#eng-25)).',
];

/** Decisions taken (short); the full record is in the history files linked. */
export const DECISIONS = [
  '**Files are the source** (2026-12-17 … 19): objects, rigs, figures and scenes are library files, not code; trees, plants and the climbing rock stay procedural; village props one file per kind with a few parameters; a kind\'s behaviour goes through its rig file\'s events; geometry from parameters is computed once by the editor or a maker script and stored as a file that keeps its parameters; the parameter list belongs to the file ([code to files](history/code-to-files.md)).',
  '**No duplicates, maximum reuse and uniformity** (2026-12-23): one library object reused wherever the same kind of thing is made; one system per job in the engine (for example one GPU fish system for every swarm and school, scattering from whatever threatens it).',
  '**The Rig**: a plant is shown only by its motion map; skeletons are stored in the parent frame (rig files version 2); one mass source per flyer, its rig file; worn gear (cloaks, hoods, the military helmet, the pack) are library objects worn through the garment fit (2026-12-23).',
  '**A person from a picture**: rigged only on a button, never on import; the photo is never saved with the object (reimport, or rig from the 3D model) (2026-12-23).',
  '**Game logic**: scripts run in a Web Worker with a time limit per scene; rules are edited as a node graph (2026-12-23).',
  '**The Ollama orchestrator**: a default model per plan and chunk; `null` means "not given", fields are cleared only by an explicit `clear` list; `plan_accept`, the `proposed` status and integer ids kept; use qwen3-coder for `plan_propose` (1b models propose weakly).',
  '**Small ones**: the brazier\'s legs may scale with the bowl; swarm density stays in groups per 100 m²; "Belt with pouches" is now "Belt"; the aspis shows its file\'s own rim and boss.',
  '**The look (AAA decisions D1–D12, 2026-12-11)**: three.js upgraded (r187, done); small permissive files may be vendored under src/vendor/ with their licence, still no npm dependencies; **CC0 only** for assets, no credits screen, no scans of real people, no mocap data, no purchases; everything in the repo (no LFS or CDN), sizes kept by resolution per tier; no offline tool installs (asset work in the engine or node scripts); TRELLIS.2 runs on the laptop through trellis.cpp; no texture compression (A8 keeps only model optimisation in JS); a discrete GPU is available to measure high and ultra; WebGPU/TSL (A15) after A1–A9 with the GPU grid solvers ([the questions and answers](history/AAA-plan.md#5-what-the-user-needs-to-provide-or-decide)).',
  '**Motion capture and 3D generation** (2026-12-10): MediaPipe Pose Landmarker (Apache-2.0) with our own retargeting; TRELLIS.2 (MIT) as an outside service; not GVHMR, WHAM, Hunyuan3D; UniRig replaced by our own skeleton fitting.',
];

/** The round of agent work running now (one package per agent and worktree); a package leaves this list when merged. */
export const ROUND_INTRO = 'The packages being built now, each one agent in its own worktree ([how a round runs](#how-a-round-runs)). A package leaves this list when it is merged: its items are then updated above (what is left) and in [the done items](history/done-items.md). The rounds before: [next-agents](history/next-agents.md) and git.';
export const ROUND = [
  '**WP-L · What is still made in code, into files** ([FEAT-200](#feat-200), P1 · L), started 2026-12-23 on the user\'s question "when will the remaining ones be converted": src/models biggest first (catacombs, carrier, waterWorks, hallway, spaceship …) and the drone camp\'s small pieces (desk, pads, mast, jammers, panel, lamp poles, sandbags) — the wp-e agent; src/render geometry biggest first (routeProps, cityProps, church, enemies …) — the wp-l agent (first part merged: 23 render files read through render/fileShapes.js). No duplicates: one library object reused wherever the same kind of thing is made.',
  '**WP-P · A group\'s home as a place in the world** ([FEAT-232](#feat-232), P2 · M), started 2026-12-23 at the user\'s request: a placed group\'s home and a patrol\'s area name an area of the scene, drawn with the terrain editor\'s Areas tool.',
  '**WP-N · One plan** (this file): the plans merged into PLAN.md, the done items into the history and the engine docs.',
];
