# The frigate

A Spanish frigate of the 1780s (after the Fregata Siglo XVIII replica): her layout, voxels and drawing,
and her simulation under sail (sails on the cloth solver, rigging, a six-degree-of-freedom hull, anchors,
guns), held to her voxels at her berth or under way across the world of places. Her crew, voyages and
the shipyard: [ship-crew-and-voyages.md](ship-crew-and-voyages.md); fighting: [sea-battle.md](sea-battle.md).

Main files: src/vehicles/ship/frigateLayout.js, library/models/frigate.json, render/frigateHull.js, render/frigate.js,
render/frigateSail.js, src/vehicles/ship/frigateSim.js, src/vehicles/ship/sails.js, src/vehicles/ship/rigging.js,
src/physics/floating/hullDynamics.js, src/vehicles/ship/anchors.js, src/vehicles/ship/cannon.js, src/vehicles/ship/frigateWorld.js,
src/vehicles/ship/frigateDecks.js, src/ai/commanders/sailingMaster.js.

## The ship and her place

46.2 m on deck, 11.5 m in the beam, 5.35 m draft; 26 eighteen-pounders on the gun deck under the upper
deck, ten eight-pounders on the quarterdeck and forecastle; three masts with tops, topmasts, topgallants
and their yards; square sails on the fore and main (course, topsail, topgallant) and a mizzen topsail, a
spanker, three jibs and three staysails.

She lies at the docks of the Fantasy world (`?scenario=frigate`; place `frigate`, label *Frigate (at
the docks)*): head to the east in the deep bay south-west of the village (8.7–17 m of water under her),
sheltered by the village's coast to the north and the great forest's to the south-east, her starboard
side to the stone quay, a brow from the quay up to her entry port (the road from the village square comes
down to it; [the docks](../world/fantasy-world.md#the-docks-and-the-shipyard),
[the shipyard](ship-crew-and-voyages.md#the-shipyard-a-damaged-ship-mended)). A boat at the village's
landing stage (*Boat: out to the frigate at anchor*, E) rows you out to her entry port on the starboard
side; E there takes you back down into the boat and ashore. Alongside the quay her boats are aboard (the
launch on the booms over the waist).

## Her layout (src/vehicles/ship/frigateLayout.js)

**The layout is the contract**: `frigateLayout()` returns plain numbers (no three.js) that the model,
the drawing, the simulation of sails, rigging, anchors and guns and the crew all read. Ship's frame,
metres: x forward, y up (0 the waterline at rest), z to port.

Its data is her rig file's layout (public/examples/rigs/frigate.rig.json, `layout`; FEAT-206 R3 her lines, FEAT-205
(e)(3) the rest): `tables` (her hull's lines), `hull` (name, displacement, keel, the decks' heights, the breaks,
planking, wales, paint), `masts` (the yards' place forward of their mast, the shrouds a side, each mast's pieces, top,
crosstrees and yards), `spars` (the bowsprit's steeve, heel and length, the jib boom along it, the gaff and the boom),
`guns` (each deck's gun and carriage, its shot rack, its port and its ports), `fittings` (the booms, capstan, bitts,
anchors, wheel, rudder, tiller, the entry) and `points` by type (hatch, ladder, boat, lantern, galley, pump; the
hawsers' and the brow's). frigateLayout.js works out the rest by its rules: the decks' outlines, the rigging's leads
and pins, the sails' cut, the guns' crews, the walk. test/layoutsMoved.test.js: the same layout as when it was code;
her guns field by field (ENG-138), so a changed field is named: each gun's old `shot` (kg) is now its `munition`'s
mass in her rig's munitions (FEAT-243), the one field changed on purpose since.

- `hull`: `halfBreadth(x, y)` (midship section with round bilge and 1 m tumblehome, fined to the stem,
  the run to the sternpost, a wide transom stern), `stemX(y)`, `sternX(y)`, `railY(x)`,
  `innerHalf(x, y)` (less the side's 0.3 m), the wales and paint bands; `deckOutline(y, x0, x1, inset)`,
  `inOutline`, `outlineArea`.
- `decks`: `gun` (y 1.5), `upper` (3.75, full length; the waist open from x −11 to 11), `quarterdeck` and
  `forecastle` (6.0, aft of −11 / forward of 11), two `gangway`s along the waist at 6.0; each with its
  outline, open hatches, masts through it, and clear height under the beams (1.8 m under every covered
  deck: deck 0.25 and beams 0.2).
- `ladders`: companion ladders at 45° (a quarter metre up and along per step, so the voxels' stairs are
  walked as any): gun deck to upper deck through the main, fore and after hatches; upper deck to
  quarterdeck and forecastle at the breaks, both sides.
- `masts` (fore x 15.5, main 1.0, mizzen −14.0): `step`, `height`, `parts` (lower, topmast, topgallant),
  `tops` (centre, size, lubber's hole; crosstrees), `hounds`, `cap`, `yards` (`{ id, x, y, lowered,
  length, radius, sail }`; `lowered` where a topsail or topgallant yard comes down to). `yards` by id;
  `spars`: bowsprit (steeved 30°), jib boom, spanker's gaff and boom; `stays`.
- `sails` (14): `{ id, kind 'square'|'fore-and-aft', shape, corners, area, mast, yard, below, stay,
  halyard, sheets, tacks, braces, clewlines, buntlines, downhaul, outhaul, peakHalyard, brails }`;
  corners in the rest pose: a square sail's `headL headR footL footR` (L port), a headsail's `head tack
  clew`, the spanker's `throat peak clew tack`. 1 386 m² in all (main course 206 m²).
- `rigging` (262 lines): `{ id, kind, from, via, to, pin, sail, yard, mast, side, radius, length }`.
  Standing (no pin): shrouds (lower 8, 9 and 6 a side on deadeyes at the channels; topmast;
  topgallant), futtocks, stays, backstays, bobstays, bowsprit shrouds, lifts. Running (115, from where it
  works through its leads `via` to the pin `to`): halyards (a course's jeers), sheets, tacks, braces,
  clewlines, buntlines, jib downhauls, the spanker's peak and throat halyards, outhaul, brails and sheet,
  the gaff's vangs.
- `pins` (302) on `rails`: pin rails along the bulwarks from quarterdeck to forecastle, fife rails at the
  masts' feet; every running line on its own pin (nearest free one on its own side).
- `ratlines` (12 sets): `{ mast, side, level 'lower'|'topmast', shrouds, spacing 0.38, rungs, corners }`.
- `guns` (36): `{ id, deck 'gun'|'upper', level, side, index, at, port { centre, width, height, sill, head,
  lid { hinge } }, axis, muzzle, breech, trunnion, carriage { front, rear, … }, recoil, weight, calibre,
  shot, length, crewSpots, rack, cartridges, rammer, sponge, tub }`. An 18-pounder: 2 130 kg, 137 mm bore,
  8.2 kg shot, 2.75 m long, 1.4 m recoil, a crew of nine; an 8-pounder 1 100 kg, a crew of six.
- `capstan`: x −6.0 on the upper deck, 10 bars of 2.4 m (ends sweep 2.75 m), the `drum` (radius 0.42,
  3.87–4.75 m up; cables come in at 4.4, the hawse holes' height), the `head` with bar holes, four
  `pawls`, `haulPerTurn`. `bitts`: riding bitts at x 13.4.
- `anchors` (two bowers): `cathead`, `hawse { out, in, r }` (through the bow under the forecastle),
  `cable { path (ring, hawse out, hawse in, bitts, drum), length 219 m, diameter }`, `anchor { weight
  2 400 kg, shank, stock, arms, ring, crown }` (stowed at the cathead), `stopper`, `fish`.
- `wheel` (double wheel on the quarterdeck, axis along x), `rudder` (axis up the sternpost, chord, ±35°),
  `tiller`; `boats`, `booms`, `entry`, `lanterns`, `magazine` (scuttle on the gun deck), `galley`,
  `pumps`, `hatches`.
- `crewStations`: `sails` (per line the men tailing on from its pin, task hoist/trim/brace/furl; per
  square sail the men on its yard's footropes), `capstan` (two to a bar), `guns` (each gun's spots),
  `helm`, `anchors` (catting, stopper, cable).
- `walkColliders`: `deck`s, the three `top`s, `ladder`s (and the entry from the water), `ratlines`
  (climbable quads to the top or crosstrees), `footrope`s, `cylinder`s (masts, capstan) and `box`es (each
  gun run out, wheel, launch, bitts).

## Her voxels (library/models/frigate.json)

The hull's side 0.3 m thick up to the rail, the transom, the keel; the hold under the gun deck filled
(ballast and stores, so the sea never shows inside: a 0.75 m shell under the deck and inside the planking,
hollow within; a round shot is spent in half of it); decks a voxel thick, companionways open, stairs a
voxel column a step; masts' feet, capstan, bitts, galley stove, wheel, guns on their carriages (oak and
iron), the launch on its booms; gunports cut through. All hidden (210 000 voxels at 0.25 m): she is drawn
over them. Her place: 53 × 15 × 31 m at 0.25 m (with the docks beside her), her waterline 5.75 m over its
floor. Model params include `sails` (set/furled: how she is drawn until worked; at anchor furled),
`nation`, `hull` (false: no voxels, a ship at sea), `cruise`, `way`, `land`/`landX`/`landZ`, `crew`,
`crewDemo`, `gunPace`, `crewGroup`. In her berth the voxels are read from her library file
(`generated/frigate/…`, furnished or unfurnished, made by `tools/authoring/primFiles.mjs frigate`, models/primFile.js
`primModel`: [models from their files](../world/models.md#models-from-their-files-primmodel)); her flag, sails,
looks, course, land, crew, gear, load and boat's way do not shape her, and her pass makes the prop that carries them
and the entry port's portal. At sea (`hull` off) she lays nothing and has no file.

## Her drawing (render/frigateHull.js, render/frigate.js)

Drawn in her frame, textures in her frame too (`space: 'object'`: she may move).

- **The hull** (bound to its voxels through render/villageDrawing.js: each part chars, glows and burns
  away with the voxels under it; never shown as voxels far off): planking strakes lofted on the
  half-breadths (17 girth strakes under the waterline, level ones over it so the gunports' sills and heads
  are seams), butted every ~6 m and staggered, each plank a part with its edges set in; from the keel up to the
  main wale's foot (0.55 m) instead one smooth skin lofted on her frames (`lowerHull`, `lowerHullGrid`: every
  vertex on the hull's face, so a trough bares no step; its normals smooth over the side and leaned at each
  strake seam, the planking a line in the light; in panels of two strakes by 3.1 m, staggered, each a part
  burning away with its voxels; numbers in src/files/rules/frigateSkin.json; test/frigateLowerHull.test.js;
  render only: her buoyancy and damage are her layout's and voxels'); copper sheathing
  below the waterline, black wales and upper works, an ochre band along the gun deck's ports; red ochre
  inside, the ports lined, the rail capped. Stern: rounded transom, great cabin gallery of seven lights
  between gilt mullions, stern walk with balusters, quarter galleries, carved taffrail with the arms, three
  gilt stern lanterns. Bow: knee of the head, head rails, a crowned gilt lion on the stem, catheads with
  gilt faces, iron-lined hawse holes. Decks: 1 086 planks (instanced, one draw) over pitched seams, beams
  and hanging knees, stanchions, waterways, coamings and gratings, companion ladders, the cabin bulkhead,
  breastwork rails, gangway rails. Fittings: pin and fife rails, 302 belaying pins with a coil on each in
  use, channels and chainplates, riding bitts, galley stove and chimney, pumps, belfry, binnacle,
  skylight; on the gun deck shot racks, cartridge boxes, rammers and sponges on hooks, match tubs, mess
  tables. **Library parts** since WP-PLACEPARTS6 (FEAT-491 stage 6a): `ships/parts/frigate/hull` (what every seed
  draws alike: a piece a material, its parts' triangles in the drawing's order; its entry's drawing the parts list:
  each part's name, material and detail, a run of its piece's triangles, an instance of a kit shape and its matrix, or
  where the lion and the launch are laid), `ships/parts/frigate/kit` (the shapes it repeats: deck planks, beams,
  knees, pillars, stanchions, pins, coils, balusters, partners, shot) and `ships/parts/frigate/hull-<key>` a seed (its
  carvings' lumps and every part's tint: render/frigateHull.js `frigateHullId`, the seed only), made by
  `tools/authoring/makeFrigateParts.mjs` from render/frigateHull.js at its REV (`--check`); a seed with no file is
  drawn with the default's (warned). render/frigateHull.js `buildFrigateHull(seed, P)` builds the parts from them
  (null while they are read). Kept in code: her shape as numbers (`hullPoint`, `lowerHullGrid`, the wet band; her
  layout's half-breadths, decks and ports are what the sim reads for buoyancy, hits and walking: none of it from these
  files), and everything that follows the sim (her motion on the water, damage and holes, burning, the guns, lids,
  capstan, wheel, rudder, anchors, lanterns, rig, sails and crew). test/placeParts6.test.js.
- **The rig**: masts (tapered, hounds, iron hoops), tops (planked, rimmed, after rail, trestle and cross
  trees), caps, crosstrees, bowsprit with gammoning, jib boom, spritsail yard, martingale: merged. Yards,
  gaff and boom: one instanced spar. Every line (standing and running rigging, ratlines, footropes and
  stirrups, deadeye lanyards, anchor cables, each gun's breeching and side tackles): segments of one
  instanced tube (3 880), sagging by their length; blocks at every lead and deadeyes, instanced. **Library parts**
  since WP-PLACEPARTS8 (FEAT-491 stage 6b): `ships/parts/frigate/rig` (her still spars as every seed draws them: a
  piece a material, `rig:<material>`, its parts' triangles in the drawing's order; a stump a mast, `stump:<mast>`;
  its entry's drawing the parts list: each part's material, its mast (gone with it: `setMastLost`), its triangles,
  and whether its tint is jittered by her seed's stream, ±0.05, as the code drew it; the stumps' tops) and
  `ships/parts/frigate/rig-kit` (the shapes repeated, each about its own origin: the yards' unit spar, the block,
  the deadeye, her launch's oar, the shot hole and stove-in planking with their painted colours), made by
  `tools/authoring/makeFrigateRig.mjs` from render/frigate.js, frigateSail.js and frigateDamage.js at its REV
  (`--check`). render/frigate.js `addRig` merges the spars with what stands still, in the old order (a seed's tints
  drawn from its stream as before), `fitRig` when she was built before the files were in (built bare, its materials
  made with her, fitted with her other files); render/frigateHull.js `frigateRigFiles`, `rigKitShape`. The block
  was a lump of `Math.random`'s, each frigate's its own: the file's is one (drawn on sim/rng.js `seedRandom(1)`).
  Kept in code, as they follow the sim: the sails' cloth (a grid a sail, bellied, set, furled, braced, torn and shot
  away), the lines (a unit tube along each line's polyline as it sags, hauls and parts), the flags (waved), where each
  yard, the gaff and the boom are (hoisted, braced, swung, gone with a mast), the crew (posed by their work: what they
  hold was kit/tools/ship-tools already; a staff is a rod sized to it), the holes' places, the grapnels' lines, fire,
  smoke and her voxels; and THREE's primitives sized by a number (the lines' and cables' unit tube, a cannon ball, an
  abandoning boat's bowl, the saw's blade, a plank on the shoulder). test/placeParts8.test.js. The lines
  are kept at least 0.75 px wide on screen (`linesNoSparkle`: each tube widened in its vertex shader by
  radius and depth, alpha its coverage, so far off the rig is a faint web, not glitter; the line mesh is
  transparent for it).
- **The sails**: one mesh, each sail a grid (15 × 13 square, 11 × 12 fore-and-aft) with uv in metres, its
  rest shape full (a square sail bellied forward, a course's foot cut in a curve). The canvas lets light
  through: its shaded side glows (an emissive of canvas colour scaled twice a second by the sun and sky,
  render/view.js), so a sail seen from its lee is not black and at night is dark. Flags: the nation's
  ensign at the gaff's peak and a pennant at the main truck (`buildFlags`, colour functions over the cloth,
  streaming and flapping; see [flags](sea-battle.md#flags-and-ships-at-sea)). They stream down the **apparent
  wind** at the gaff's peak (the true wind there less her own motion, level, in her frame: vehicles/ship/frigateSim.js
  `Frigate.flagWind`), the same in the world (render/frigateSail.js) as in the Rig (render/rigShipWeather.js).
- **What moves**: the guns (instanced barrels and carriages), the gun deck's 26 port lids (instanced,
  ochre outside, red inside, hinged at the head), the capstan (drum, whelps, head, cable turns, bars), the
  wheel, rudder and tiller, the two anchors, the lanterns' glass.
- **Parts from library files**: the guns, anchors, capstan, port lids, wheel, rudder and lanterns are drawn
  from ships/parts/ship-gun, bower-anchor, capstan, port-lid, ship-wheel, rudder, gun-deck-lantern,
  stern-lantern; the figurehead (ships/parts/figurehead) and the launch (ships/boats/launch) are parts of
  the hull. `frigateParts` reads them once for every frigate, each piece in the frame the drawing moves it
  in (barrel about its rig's `elevation` pivot, carriage under the trunnions, anchor from its `ring`,
  capstan about its `capstan` axis, lid about its `hinge`, wheel and rudder about theirs, lanterns, lion
  and launch at their `mount`); render/frigateHull.js `buildFrigateHull(seed, P)` takes the shapes.
  In a page they are asked for as render/frigate.js loads, with the default seed's hull files and her rig's (WP-FRIGATEFIX: in
  long before the world's frigates are built, so she is built whole; asked for only when she was drawn, WP-PLACEPARTS6,
  her hull was built bare in every page and built again after the scene had said it was ready, and the frigate zone
  lost her crew, her furled sails and the yard's slip hull and men); another seed's hull files when she is drawn; in
  node when she is drawn (read at once). Until they
  load the pieces are drawn empty and fitted on the next frame they are all in (`fitParts`); a hull built bare (no
  hull files yet: nothing; no lion and launch yet: without them) is rebuilt with them (`rebuildHull`, keeping the
  materials, in the bare hull's place among her children, her launch looked for again); the scene waits for them
  (render/props.js `filesReady`). Normals are the files' (creased at the library's 35°). test/frigateFix.test.js.

**Drawing API** (render/frigate.js `FrigateDrawing`, its group's `userData.drawing`): `setYard(id, { y,
brace })`, `setSpar('gaff'|'boom', { swing, peak })`, `setLine(id, points)` (segments spread over a new
polyline), `linePoints(id)`, `sailGrid(id)`, `setSail(id, positions)` (normals rebuilt),
`setSailSet(id, amount)` (1 set; 0 a square sail rolled on its yard, a headsail down its stay, the spanker
brailed to the mast), `setGun(id, { run, elevation })`, `setLid(id, open)`, `setCapstan(angle, bars)`,
`setWheel(angle)`, `setRudder(angle)`, `setAnchor(id, matrix | null)`, `setLanterns(glow)`,
`setMastLost` (see [the sea battle](sea-battle.md#damage)). The simulation drives it each frame through
render/frigateSail.js `driveFrigate`, called from `FrigateDrawing.update`.

**Level of detail** (`FRIGATE_LOD`, by her size on screen): 0 everything; 1 (under ~200 px) ratlines,
lanyards, footropes and the hull's fine detail off, no shadow from the lines; 2 (under ~55 px) running
rigging, blocks, deadeyes, guns and capstan off, no shadow from the sails. Lines are drawn by tiers out of
the one instanced mesh (its `count`): standing, then running, then fine.

**Cost**: 58 draw calls close by, 50 at level 1, 43 at level 2 (lines 3 880 / 2 234 / 754 segments);
374 000 triangles (hull 235 000). Building hull and rig ~0.5 s in node; binding the hull to its 210 000
voxels a few hundred ms (a 1 m grid of them for its 4 420 parts); following them ~6.5 ms a quarter second,
spread over frames (≤ 4 ms a frame). On Intel UHD the Fantasy world's frigate place draws as other places
do. The sails are resampled onto their grids every frame near (twice a second far), the lines ten times a
second at full detail.

## Under sail: her simulation (src/vehicles/ship/frigateSim.js)

`new Frigate({ x, z, heading, level, sails: 'set' | 'furled', hold })`, stepped `ship.step(dt, { wind: {
speed, dir }, waves, t, level, floor(x, z), eye, hooks })`. In the world every `frigate` prop gets one
(src/vehicles/ship/frigateWorld.js `addFrigate`, stepped by `stepFrigates` in sim/simulation.js after the boats'
spray, with the weather's wind, the sea's waves, the voxel sea bed and the camera's distance), on
`world.frigates` `[{ pr, ship, level, floor, hooks }]`.

### The sails (src/vehicles/ship/sails.js)

Each is a sheet of canvas held at its edges: a square sail's head laced to its yard (hoisted, braced round
its mast), its clews on sheets at the yardarms below (a course's out to the side), hauled up by clewlines
and buntlines when clewed up; a headsail's luff along its stay, its clew on its sheet; the spanker's head
on the gaff, luff to the mizzen, clew at the boom's end (gaff and boom swing to leeward).

The cloth is a net of the one line simulation (sim/lines.js `makeCloth`; see
[lines, cloth and soft bodies](../physics/lines-cloth-and-soft-bodies.md)): a grid in the ship's
frame by the quality tier (FEAT-100, src/files/rules/sailNet.json: 8 × 8 on low and lowest and with no tier set,
node and the tests, the rig file's `sail.n`; 10 medium, 12 high, 16 ultra; `gridOf(s)`, the ship's `env.tier`:
`s.gridWant`; a whole sail's net is made again at a new tier's grid, a torn, holed or burning one keeps its own
until it is mended or let go; each tier steps the same every time), held edges pinned where the rig has them, each clew tethered within its sheet's eased length,
thread lengths the sail's cut as spread now, gravity in her heeled frame (`env.gv`), stepped at most 30
times a second. Wind on each panel is the net's outer force (`net.force`): the apparent wind V (true wind
at its height on a log profile, less the ship's motion there, rolling included) at angle of attack α
presses ½·ρ·|V|²·A·Cn(α) along the panel's normal (Cn = Cn_max·(1 − e^(−α/0.2)), Cn_max 1.3 square, 1.45
fore-and-aft) plus a little skin friction, × `SAIL.press` (40 %); a panel under ~7.5° shakes. So a sail
bellies to leeward (a course or topsail 15–25 % of its width), shakes head to wind, flogs with a sheet
gone, and a square sail with the wind on its fore side is pressed back against the mast. Rain wets it
(heavier).

**Holes and tears.** A round holes the cloth, a blade slits it, threads part past their strength
(`shotThroughSails`, `bladeThroughSails`; what is gone is the sail's `torn`, and a sail torn by the damage
model has its net opened to match). A man's blade (sim/clothCut.js `bladeStroke`) slits the sails of ships
near it. **A hole or slit widens** (the solver's tear fronts): under the wind's load and its own weight,
thread by thread from its ends, faster in a gale, in wet (`s.wet`), old (`s.strength`) or burning canvas
(`s.burn` → `net.weak`); bolt ropes round the edges and reef bands (`net.reefRows`) stop a tear, seams slow
one running across the cloths (× 1.4). A 2-cell slit in the main topsail holds in 12 m/s (14 dry), runs to
the leeches' bolt ropes in ~4 s in 22 m/s, ~15 s wet in 14 m/s; a round shot's hole starts one in a gale,
a musket ball's does not; on the finer nets the same (12 × 12: across in ~4.4 s in 22 m/s, holds in 12 m/s). **The front part way
across a cell is drawn** (render/hangingCloth.js `drawFronts`, simulated cloth only: a dark slit, a round's hole's
mark stretched, on from the opening as far as `tearProgress` has run). The seams (one every ~0.6 m, finer than
any tier's cell) stay a toughness on the down threads, not lines of their own. **Torn right across, it blows out** (`s.blownOut`, the note "splits right across
and blows out"): what no longer hangs between head and clews flogs (pressure × 0.25, hard flutter) and
draws nothing: `s.rent` (1 − (whole cells still spanned + 0.25 of the rest) / cells) takes its share off
the force on the ship with `s.torn` (the larger of the two; when the net is dropped far off it stays as
`s.torn`). The main topsail blown out in 22 m/s drives 21 % of what it did. Near the eye a sail's own
tears run; far off the damage model's "a holed sail splits in a breeze" (src/vehicles/ship/parts.js) applies.
**A gale splits a sound sail** (FEAT-201: `sailClothLoad`, the gust's hoop load in its cloth against its
strength; a reefed sail's shorter span holds), and shot, her jib boom in a ram and the kraken's arms tear the
cloth where they press on it (`shotThroughSail`, `sparThroughSails`, `limbOnSails`): [rig forces: on it
now](../physics/rig-forces.md#on-it-now). **The cloth meets her rig and hull** (FEAT-241; `sailColliders`, set
before her sails' nets are stepped): her masts' pieces and her yards as braced now are capsules, her hull to her
decks upright boxes 3 m along her; a sail aback lies against its mast, a piece torn off falls on her deck or hangs
down her side, not through her (test/sailTearWorld.test.js: the main course cut from its yard, none of it inside
her hull; 14 points inside her without them). Far off (no net stepped) nothing collides.
**Braced for the wind she feels**: `trim(rate, true)` braces her after her next step (a film's `sailOn` puts her
on a new heading in a beat's new weather, and her state's wind was the last step's: she was braced aback, the
intro's night).

**By distance** (render/quality.js `hangCloth` `sailSim`, `sailSway`; the tier's `points`, src/files/rules/sailNet.json):
simulated near while the fleet's point budget lasts (a frigate's 14 sails: 896 points at 8 × 8, 2016 at 12, 3584 at
16; her step with all of them stepped in a gale, node: ~1.7, ~2.5, ~5 ms), laid as it fills and swayed by the drawing farther off, no net far off;
drawn by render/hangingCloth.js with a sail's look, the far ones as one mesh. **The force on the ship is
always the sailing model's**: the same law on one flat panel between the sail's corners (a jib
weathercocking within its sheet's swing). Yards brace to ±35° (`SAIL.braceMax`: shrouds and stays stop
them).

**A torn sail at mid distance** (FEAT-247 (4)): within the frigate's tuning `sail.tornSim` (700 m, at most the
tier's `sailSway`) a torn, rent or netted sail is simulated even where the others only sway, so its rent flaps
and hangs as it does near (vehicles/ship/frigateSim.js; the colliders worked out once a step).

### Rigging under load (src/vehicles/ship/rigging.js)

Every line's tension comes from the sails' forces: a square sail's sheets ~30 % of its force each, a
course's weather tack, braces holding the yardarms and the yard against its turning moment, the halyard the
yard's weight; a jib's lee sheet, halyard and stay; the spanker's sheet, outhaul, halyards, lee vang;
clewlines and buntlines only while hauling. The masts' loads go into the standing rigging at the hounds:
weather shrouds (lower and topmast) take the sideways pull (F·h/(H·sin θ)), lee shrouds ease off their
setting-up tension, backstays take the drive, stays a sail aback. Each line is drawn along its leads as
they are now (braced yards, the cloth's clews), sagging as a shallow catenary, sag = w·L²/(8·T), gravity in
her heeled frame: weather shrouds taut, lee ones curved, an eased sheet in a bight. No segment has zero
length (folded cables and coincident sag points are guarded).

### Her hull (src/physics/floating/hullDynamics.js)

Six degrees of freedom on Archimedes: the hull's shape (`halfBreadth`) cut into ~4 300 cells (1 m long,
0.5 m high, a quarter of the half-breadth wide), each pushing up ρ·g·(submerged volume) under the
weather's waves (sim/buoyancy.js `waveSpectrum`: the sea render/ocean.js draws). Mass: what she displaces
to her waterline, 1 530 t. Ballast sets KG 4.4 m over the keel, GM 1.6 m (KB 3.3, BM 2.7): she rolls in
~8 s, heaves in ~5 s. Water on her: resistance ½·ρ·S·(Cf + Cw(Fn))·u|u| (660 m² wetted, wave-making
rising steeply past Fn 0.11); across, hull and keel as a low-aspect wing (lift with leeway, acting ahead
of amidships with way on: weather helm) and cross-flow drag; yaw, roll (plus the bilges' quadratic drag),
pitch and heave damped; the rudder a foil at the stern (stalling past ~25°). Added masses 5 % ahead, 80 %
across, 90 % heaving. Plus wind on her hull and rig (furled sails, spars), the anchors' cables at the
hawse, the guns' recoil. External forces: `ship.tow` (a force at a point of her frame), `ship.extra`,
`ship.loads`, `ship.impulse`, `ship.hold`.

Under all plain sail in 12 m/s (the weather's wind at 2 m; ~15 m/s at her yards): beam reach 7.5 kn,
heeled 10°, 7.5° leeway, 10° weather helm; close-hauled at 70° 7 kn but 0.9 kn to windward, at 60° 5.5 kn
and little better, at 40° nothing; running 7.3 kn; head to wind she gathers sternway. In 20 m/s with
topgallants and flying jib in she heels to ~22° and rights when it drops; in a gale's sea (Hs 3.4 m) she
pitches and rolls under 25°. Her hull meets the waves through sim/hullSpray.js (her hull as a float's
body): spray off bow and sides, slams, her wake, the seas' blows back on her.

**In a seaway.** Pitching is damped about the world's level athwartships axis and heave on the world's
vertical; yaw, roll and pitch angles are stepped from the body rates by the Euler kinematics (R =
Ry(yaw)·Rx(roll)·Rz(pitch): yaw' = (wr·sinθ + wy·cosθ)/cosφ, roll' = wr·cosθ − wy·sinθ, pitch' = wp +
yaw'·sinφ). The rudder's lift reverses when water comes at it from behind (going astern, or cross-flow
as she rolls with little way). At a crawl (under 1.5 m/s) a linear drag besides (`HULL_DYN.creep`: her
surge mass over 90 s, fading out by 1.5 m/s): the eddies off keel, rudder and stern. Results: she wears
in 9 m/s and its sea in 50–55 s, never hanging over ~20 s (test/frigatePilot.test.js); under bare poles
in 9 m/s she drifts downwind at ~0.4 m/s whatever her helm (test/frigateSails.test.js); from 1.2 m/s on a
calm sea she is down to 0.13 m/s in 5 minutes.

**Cost** (test/frigateSails.test.js, 1/30 s steps): ~2.5–3 ms a step near the camera (14 cloth sails, the
4 300 hull cells, the rigging's loads), ~0.2–0.3 ms far (flat sails); in the world at 0.2 s steps ~10 ms
(the cloth's three sub-steps).

## At her berth and under way (src/vehicles/ship/frigateWorld.js)

### Held to her voxels

Her voxels (the decks you walk) stay where the place built them, so at her berth she is held as if moored
fore and aft (`ship.hold`: a soft spring on her place and heading, ~25 s): she heaves, rolls, pitches,
heels under sail and to the guns, but does not sail off from under her decks. `ship.hold = null` frees her
for the simulation alone; in the world she is let go by getting under way.

### Under way

`getUnderWay(sim, F)`: her voxels cannot sail with her, so every voxel she owns (`owner`) is cleared
from the grid into a stash with its whole state (every per-voxel array: material, heat, char, moisture,
damage...), and the spring let go (`F.mode` 'berth' → 'underWay'). Refused (`F.refused`) while a fire
still burns in her voxels. Her decks become a walk body (src/vehicles/ship/frigateDecks.js `deckBoxes(L)`, ~620
boxes in her frame: decks in half-metre slices cut round open hatches, gangways, bulwarks and sides up to
the rail, ladders as quarter-metre steps, masts, capstan, wheel, guns and boat from the walk colliders)
on `world.walkBodies` with `ship` and `moving`, moved every step to her origin with her whole rotation
(`R`, row-major: heading, heel and pitch; sim/walkBodies.js uses it in place of `yaw`, the floor where the
world's vertical meets a box top: heeled 10°, 4 m across her deck slopes 0.7 m). The walk-through stands
on it and rides it as in a railway car (player/trainRide.js `noteBody` takes any `moving` body; `rideBody`
keeps you in her frame and turns you with her heading). Her hull's drawing stops following the voxels
(render/frigateSail.js `hullFollowsBerth`: `hull.bound` off while `F.mode` is not 'berth'; a drawing built away from her
voxels is built unbound and tied to them once berthed). It is looked at before the hull's drawing is brought up to
its voxels each frame (render/frigate.js `update`): after it, the frame she got under way found a fifth of her
parts' voxels gone and took those parts away for good (FEAT-241: her planking at the bow and stern missing as she
sailed out).

### Her bed off her place's grid

Out of her place's box (watched from the shore she sails on in her own place, or out of the place she
was carried into) the sea bed is the land of the world of places (its heightmap, src/files/landMaps.js `landMap`: the
dragon isle's file, made from the height function every place's `fantasyLand` voxelises, FEAT-205 (c);
[the land as a heightmap](../world/fantasy-world.md#the-land-as-a-heightmap)): the prop's `land`, `landX`, `landZ` (her place's
origin in that land, set in the scene file) make `F.landAt(x, z)` (`landBed`: sea level plus the land's
height, in the frame of the place she is in with `F.off`), used by `floorAt` (anchor depth, spray's
bottom) and `F.bedAt` (`stepGrounding`, src/ai/commanders/naval.js). She touches a sandy shore and strikes rock
(`landRock`: rock where steep or high, sand on shores and sea bed) on another place's coast without its
voxels. Without a land the open sea outside the grid is 30 m deep.

### Places follow her; one sea

**Places follow her** as they follow a train (main.js `followShip`, like `followTrain`). Aboard her under
way (on her deck body), when she sails 2 m into another open-air place's box (`shipPlaceAt`; her own
place first; between places she stays in the one she is in) that is built (places within 150 m of where
she will be in 20 s are built ahead in the background) and has a sea, the world changes place with her:
`carryFrigate(F, from, to, d)` moves everything of hers by the places' offset (body, anchors, shot in
flight, berth, the sailing master's marks, the prop) and her entries in `frigates`, `props`, `walkBodies`.
There she owns no voxels (`F.owner` −99, `pr.away`: drawn unbound); her stash stays her own place's
(`F.home`, `F.off`); berthed, she is carried home first. Her own place's portals on her decks (the entry
port's boat) ride with her (`F.riders`, in her frame, put back at her berth).

**One sea.** Wave phases are taken from the place's origin in the world of places (`world.seaOrigin`
[x, z], set by render/view.js; sim/buoyancy.js `waveSpectrum(weather, origin)`, sim/waveSpray.js
`seaWaves`; render/ocean.js `SEA_WAVES.uSeaOrigin` in its shaders, `gerstnerAt`, `heightAt`): the same
point of the world has the same waves in every place's frame, so carried across she is within a
centimetre of where she would have been (test/frigateSeaway.test.js). Her drawing is carried into the next
place's props with her (render/props.js `FRIGATE_DRAWN`, `rehome`), not rebuilt, and a kept place she has
left no longer shows her.

### Shot, fire and damage under way

Her voxels are in the stash, but her hull is still a target: `hullHit(F, p0, p1)` (a segment against her
hull's shape in her frame) is checked by another ship's round shot (`worldHooks` hit), by arrows and
rockets through `sim.hitEnemy` (sim/explosions.js), and by the other weapons: a rifle, pistol or machine
gun round (sim/wounds.js `shoot` asks `sim.shipShot`: it lodges in her planking, a `bulletImpact` on oak,
`F.roundsIn`); a tank's round (sim/ordnance.js `firstHit` asks `w.shipRay`, hit kind `ship`; sim/tankGun.js
hands it to `sim.shipRound`: the long rod goes through as 4.6 kg round shot, the HE shell bursts at her
side); a burst (sim/explosions.js `explode` calls `sim.shipBlast`: breaks her stashed voxels within
~0.25·∛(E/100 kJ) m, 0.4 m for a grenade, ~1.1 m for a shell, and heats those round them, alight within
half again).

Round shot (`strikeUnderWay`) goes on through her stashed voxels as they were at her berth along its way
through her frame (`stashCell`: her frame → `F.berthBody` → the cell), breaking each it has the energy for
(`breakEnergy`: an 18-pounder at 420 m/s goes through both sides of her gun deck), out the other side
with what is left; the blow (`ship.impulse`) of the momentum lost; heard; listed. **What it breaks is
thrown** (`throwStashed`, up to 14 a strike; rockets and bursts too): each broken voxel becomes world
debris (sim/vessels.js `stepDebris`, as `launchVoxel` makes them) from where it is in her now, with her
motion and the shot's way, hot or burning as it was. A rocket breaks those within 0.5 m; a rocket or a
burning arrow sets what it strikes alight (its ignition temperature + 40 °C) and heats those round it
(320 °C). Broken voxels are left out when her voxels are put back: the holes are there at her berth.

**A fire aboard under way** (`stepStashFire`, each step while any stashed voxel is warmer than the air):
the stashed voxels burn in place (neighbours as at her berth) by the engine's fire on voxels off the grid
(physics/chunkFire.js `stepChunkFire`: the solid pass's laws, the grid's thin skin, 25 kW/m² from flames
onto neighbours' open faces; see [floating: the ship on the engine](../physics/floating.md)): a voxel at
ignition temperature with fuel, dry enough and a face to the air burns, fuel and char going as the heat
release burns them; neighbours warm and catch. What does not burn cools (a hot voxel with one open face in
~5 min; faster with more faces and with her way through the air); anything under her waterline is quenched.
`F.fireAboard` (voxels), `F.fireHRR` (W), events at start and out; heat and smoke go into the world as a
heater moved with her (`F.fireHeater`). Berthed, her voxels go back as they are: a fire still burning goes
on in the grid.

### Back to her berth

`warpToBerth(sim, F, speed = 0.6)` (`F.mode` 'warping'), as a ship was warped in by boats, kedges and
capstan: anchors weighed first (capstan at 0.6 rad/s); then hauled (`ship.tow`: the warp at her bow, at
most 150 kN along the line and 80 kN across, enough against a fresh breeze on bare poles) towards her berth
at `speed` (slowing within 0.15·d), her way across the line taken off; within 6 m the spring takes her the
rest and turns her to the berth's heading; there (0.35 m, 0.03 rad, under 0.15 m/s) her voxels are put back
into the same cells with their state, the deck body taken off `world.walkBodies`, and she is held again.
From ~120 m out at 2 m/s: ~5 minutes.

## The sailing master (src/ai/commanders/sailingMaster.js)

`new Pilot(ship, { route, anchorAt, anchor, ride, scope, on, crew, letGo })`, `P.step(dt)` after each
`ship.step`. Given her crew, his orders go through it (`crewHands(crew)`: `crew.order` letGo, weigh,
setAll / setSail, furlAll / furl, brace, trim): the men act them out and sails, yards and capstan move only
while they haul and heave; a sail ordered the other way while being worked is countermanded first (its
task belayed where it is or taken out of a queue), a trim is ordered only when the yards are 0.15 rad off
the wind's brace and nobody is bracing, an order in hand is not given twice. Without a crew (`shipHands`)
orders go through her controls at fixed hauling rates. The helm and the boats' tow are his own either way.

A new course under way: `P.goTo(marks, { anchorAt })`, `P.steerFor(heading)`; helpers
`headToWind(dir)`, `headingOf(dx, dz)`. `P.phase`:

1. **letGo** (`letGo: true`, anchor stowed: let go to `scope`, riding once off the cathead) →
2. **riding** (`ride` s at anchor) →
3. **weigh** (capstan at 0.6 rad/s; aweigh: `on.underWay`) →
4. **makeSail** (the side to cast her to, towards the first mark) →
5. **cast** (head to wind a square-rigger cannot sail off it: her boats tow her bow round, `ship.tow`
   30 kN across 22 m forward, to the side of the first mark, until she lies 80° off the wind; with a crew
   the boats hold her head 80–100° off while the sails are loosed and sheeted home, letting go once fore
   and main topsails are set to 0.7) →
6. **sail** (topsails, courses, jib, fore topmast staysail and spanker set, yards trimmed; steering for
   each mark, never closer than 70° to the wind; to windward she holds close-hauled; she goes about by
   wearing, spanker and mizzen topsail taken in while she bears away and set again once round, her rudder
   and headsails alone paying her off (in a beam sea she hangs at most ~20 s, `P.wear.hang`); caught aback
   with sternway she is cast again; a mark is rounded within 60 m or once abreast of it across the wind) →
7. **home** (a beam reach to her anchorage's line downwind of it: she cannot work back to windward) →
8. **roundUp** (on the line: all clewed up, yards squared, her head put to the wind; her headway gone, a
   minute after the helm went down, or within 8 m of the spot: let go) →
9. **anchoring** (crew at the pawls and stopper) → **anchored** (`on.anchored`, anchor off the cathead).

### The demonstration

`sailDemo(sim, F, { reach = 90, ride = 20, rest = 30, warp = 1.2 })`, stepped in `stepFrigates`; `F.demo`
{ pilot, phase: sailing | resting | warping }. In the app: the ship's orders panel, `\` then `=`
(ui/frigateOrders.js `sailingMaster`, `F.startDemo`); `=` again while she is out: sails furled and yards
squared by the men, she is warped home. The crew's own routine stands down while he has her and while she
is away from her berth. She gets under way, lets go her starboard bower and rides to it; he weighs, casts,
sails two marks across the wind from her berth (`reach` m to one side, then 0.45·reach downwind and
0.9·reach to the other), comes home and anchors downwind of her berth; after `rest` s she is warped in at
`warp` m/s and her voxels put back. In 9 m/s (Hs 2.1 m) the whole turn takes ~32 minutes of world time
(~9 600 steps of 0.2 s, ~13–17 ms each in node): weighed by 1.5 min, under sail by 2, her circuit 300–800 m
out at up to 7 kn heeling to 19° as she rolls, anchored at ~13.5 min some 800 m downwind of her berth,
warped home by ~32. In a seaway she sails her marks wide (leeway and seas carry her downwind).

## The anchors (src/vehicles/ship/anchors.js)

`letGo(anchorId, { scope })`: the bower falls from the cathead through air and sea (weight less buoyancy
against drag: ~4.5 m/s), the cable running out through the hawse, the capstan turning backwards with its
pawls off. It strikes the sea bed (the voxels under it; a puff of sediment), digs in, and the cable is
veered to the scope asked (or three times depth plus the hawse's height). The cable hangs as a catenary (60
N/m in water, part lying on the bottom; past its length it stretches, damped): its pull at the hawse swings
her head to the wind and holds her downwind of the anchor; the wind veers, she swings. An anchor holds 2×
its weight on the bottom, up to 8× bedded in; pulled harder it drags and beds itself in as it drags.
`weigh(anchorId, rate, maxTorque)`: the capstan turned at `rate` (rad/s) hauls in its drum's girth a turn
(2.95 m), pawls clicking eight times a turn, heaving her up to the anchor; the torque needed is the cable's
pull at the drum (`capstan.torque`); more than `maxTorque` and it stands on its pawls. Hove short, the
anchor breaks out, comes up under the hawse and is catted.

## The guns (src/vehicles/ship/cannon.js)

Each gun has its lid, its run (out against the side, or in by its recoil) and its loading in order:
`openPort`, `runIn`, `sponge`, `loadCartridge`, (`loadWad`), `loadShot`, `ram`, `runOut` (lid open),
`prime`, `fire(gunId, linstock)`; every step out of order is refused with its reason (no loading a foul
gun, nothing through a shut port, no firing unprimed, run in, or without a lit match held by a crewman
within 0.6 m of the vent).

Fired: the priming flashes at the vent, 0.12 s later the charge: flash and powder smoke at the muzzle, the
ball away at 480 m/s (8-pounder 450) plus her own way, and the recoil (6.9 kN·s: 2.5 m/s for 2.7 t of gun
and carriage) rolling it back until the breeching takes it up as a stiff damped spring (no more than ~8 cm
past its 1.4 m); it is left run in, foul. The reaction kicks the ship: one gun heels her 0.04°, a
broadside of 13 rocks her ~0.5°. The ball flies with gravity and drag (sphere Cd by Mach, ~0.9 at Mach
1.4): first graze ~330 m fired level from the gun deck, 1 550 m at 5° (4 100 m in vacuo), arriving at
~170 m/s (`flightRange` gives the table). On the sea: a column of water where it falls in (sim/hullSpray.js
`pushSpray`), a skip when it strikes under 7° (ricochets on, slower). On voxels: solid shot breaks through
what its energy takes it through (~0.4 MJ a metre of oak, ~1.1 MJ of brick: an 18-pounder through half a
metre of brick), voxels thrown ahead, dust (render/tankFx.js), the strike heard; it stops in what it
cannot.

Effects come from `ship.fx` (render/frigateSail.js draws vent and muzzle; frigateWorld.js pushes splashes
into the spray, `shot: true`). The splash is a column (sim/waveSpray.js `emitColumn`: big blobs thrown at
0.55–1.05 × `vUp`, 20 m/s where it falls in, 11 where it skips: ~10–15 m and ~5 m high, bursting into drops
and mist, a ring of mist and white water at its foot), drawn wherever spray is worked out
(render/waveSpray.js, within `SPRAY.far` 900 m of the eye; 20 + 8 parcels near, 6 + 3 big ones past 160 m,
taking a little more than the boats' share of the pool if needed), where an oar's splash shows only within
90 m. The flash is a glare (render/frigateSail.js `makeGlare`: additive points, one draw call, at most 48,
sized in metres near and never under 5 px far): three at each shot, at the port and along the bore,
0.08–0.16 s.

## Her controls and state

The controls move at the rate they are hauled; angles in radians. The crew drives these
([the crew](ship-crew-and-voyages.md#the-frigates-crew)).

| Control | What it does |
|---|---|
| `brace(yardId, angle, rate)`, `braceMast(mast, angle, rate)`, `braceAll(angle, rate)` | a yard braced round its mast (+ the port yardarm forward: braced up for wind from port) |
| `sheet(sailId, ease, rate)` | a sheet eased (m; 0 home) |
| `hoist(sailId, fraction, rate)` | a topsail's or topgallant's yard hoisted, a jib up its stay |
| `loose(sailId, rate)`, `furl(sailId, rate)`, `setFraction(sailId, f, rate)` | set (clewlines, buntlines, brails, downhaul): 0 furled … 1 set |
| `trim(rate)` | every yard braced for the apparent wind |
| `helm(angle, rate)`, `steer(heading)` | the rudder (+ to port: bow turns to port; the wheel follows, `ship.wheel`), or the helmsman holding a heading |
| `letGo(anchorId, { scope })`, `veer(anchorId, length)`, `weigh(anchorId, rate, maxTorque)` | the anchors and the capstan |
| `openPort`, `closePort`, `runIn`, `runOut`, `sponge`, `loadCartridge`, `loadWad`, `loadShot`, `ram`, `prime`, `elevate`, `fire(gunId, { lit, by, at })`, `vent(gunId)` | the gun drill (each returns `{ ok }` or `{ ok: false, reason }`) |

State: `ship.state` { speed, knots, heading, course, heel, pitch, leeway, twa, awa, aws, drive, side,
rudder, wheel, position }; `ship.sails[id]` { set, hoist, ease, F, ce, aoa, luff, backed, belly, swing };
`ship.yards[id]` { brace, y }; `ship.tension[lineId]` (N); `ship.anchors[id]` { state: stowed | falling |
bottom | hanging, p, out, scope, H, tension, dug, dragging }; `ship.capstan` { angle, rate, torque, pawls,
clicks, stalled }; `ship.guns[id]` { lid, x (m back from run out), elevation, loaded, foul, fired,
maxRecoil }; `ship.balls`; `ship.fx` (vent, muzzle, splash, ricochet, strike, letGo, sediment, pawl,
breakOut, catted). Frames: `ship.toWorld(p)`, `ship.toShip(p)`, `ship.pose()`.

## Tests

- test/frigate.test.js: size; every sail's lines on their own pins; guns behind their ports with crews on
  their decks; headroom, ladders joining the decks, every deck reached; capstan drum level with the hawse,
  cables clear of the masts, capstan sweep clear; crew stations and walk colliders; voxels walkable where
  the colliders say, stairs a quarter metre a step, spawn on the gangway, hold filled, ports open, every
  voxel hidden; draw calls by level, triangles, instancing; the moving parts' answers; anchorage depth;
  the boat out and back. test/frigateDrawingGolden.test.js.
- test/frigateSails.test.js: bellying to leeward, the jib's clew on its sheet; head to wind luffing and
  aback; drive falling off pointing higher; beam reach 5–9 kn, close-hauled to windward, running, no way
  into the wind; heel bounded in 20 m/s and righting; a gale's sea with spray; rigging tensions and sags;
  control rates; helm; cost; bare poles in a seaway drifting downwind.
- test/frigateAnchor.test.js: catenary; fall, sediment, capstan running back, veered, swinging to a new
  wind; weighed by turns and clicks, torque, a crew too weak; dragging in a squall.
- test/frigateGuns.test.js: the drill in order; flash, recoil within the breeching, 480 m/s, range; a
  broadside's roll; splashes and ricochets; a brick wall broken; the splash in the world's sea.
- test/frigateWorld.test.js: held to her voxels, anchor to the voxel bed, a gun heard; under way (voxels
  taken up, a walker carried 10+ m, warped back with every voxel and its heat); the demonstration.
- test/frigateDecks.test.js (deck body heeled 10°, slope, frames round trip, R of a heading alone as yaw),
  test/frigatePilot.test.js (the circuit; wearing; creep), test/frigateSeaway.test.js (one sea across
  places), test/frigateUnderWay.test.js, test/frigateFx.test.js.

## Limits

- Under way the world changes place with her only when you are aboard (`followShip`); watched from the
  shore she sails on in her own place. Off her place's grid her bed is the world of places' land: she
  touches and strikes another place's coast but not its piers or other voxels.
- A fire aboard under way burns on her stashed voxels and is not drawn on her hull (its heat and smoke
  are, from the heater).
- Seen from far off her hull rides high with the keel showing, and the hull drawing frozen off its voxels
  shows dark gaps at ~280 m (not yet looked into in the browser).
- The rigging's minimum-width line fading (`linesNoSparkle`) has not been checked in the browser.
- Waterline: the foam line is thin seen from off her side. Her lower hull is one smooth skin up to the main
  wale (AAA-13 (1), WP-HULL: not yet seen in the browser in a seaway); its seams are shading only, its butts
  not drawn. In node she heaves (pose y 4.4–7.0 m over a still level of 5.75 in a 14 m/s sea); a browser
  capture once showed her not heaving, not seen again yet.

## History

[PLAN3 AW](../../plans/history/plan3-m-az.md#phase-aw--the-frigate-her-layout-model-and-drawing),
[AX](../../plans/history/plan3-m-az.md#phase-ax--the-frigates-sails-and-the-wind-her-hull-afloat),
[AZ](../../plans/history/plan3-m-az.md#phase-az--the-anchors-and-the-capstan),
[BA](../../plans/history/plan3-ba-bz.md#phase-ba--the-guns),
[BC](../../plans/history/plan3-ba-bz.md#phase-bc--the-sailing-master),
[FG](../../plans/history/plan3-fa-fn.md#phase-fg--the-sails-on-the-one-line-solver),
[GD](../../plans/history/plan3-ga-gq.md#phase-gd--a-tear-that-widens-sailtears),
[GN](../../plans/history/plan3-ga-gq.md#phase-gn--the-ship-on-the-engine-shipengine),
[GW](../../plans/history/plan3-gr-hb.md#phase-gw--the-ships-and-the-sea-from-their-files-filesships)
