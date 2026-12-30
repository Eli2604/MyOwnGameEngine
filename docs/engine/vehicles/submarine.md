# The submarine

A WW2-style ocean-going diesel-electric boat: 68 m overall, 6.4 m in the beam over her saddle tanks, 5 m
draught surfaced (1 710 t dry, 1 930 t dived), test depth 200 m, crush depth 260 m; four torpedo tubes
forward and one aft, eight reloads forward and one aft; a deck gun forward of the sail; a crew of ~40. One
layout drives her simulation, her decks and her drawing; her frame is the frigate's (x forward, y up, z to
port, origin amidships on her surfaced waterline). `?scenario=submarine`.

Main files: src/vehicles/sub/layout.js, src/physics/floating/subDynamics.js, src/vehicles/sub/sim.js, src/vehicles/sub/torpedo.js,
src/ai/crews/subCrew.js, src/ai/commanders/subCaptain.js, src/vehicles/sub/world.js, player/subHelm.js, library/models/submarine.json,
render/submarine.js.

## Her shape and her decks (src/vehicles/sub/layout.js)

All of it is her rig file's layout (public/examples/rigs/submarine.rig.json, `layout`; FEAT-205 (e)(3)), read by
src/vehicles/sub/layout.js: her lines as offset tables (`tables`), her dimensions (`dims`: `SUB`), her decks
(`decks`: each deck's height and extent, the holes over the ladders and the conning tower's through the casing), her
ladders, hatches, tubes, racks, bulkheads, stations and boarding point (`points` by type), her compartments
(`spaces`), what stands on her decks (`boxes`, typed by kind) and her walk boxes' and fittings' sizes (`sizes`: a deck
plate, the slices, the ladders' rise, headroom and holes, the decks' insets, the lamps, the sides, ends, sail, tower
ring and bulkheads). The code keeps the rules: a deck's width (the
hull's), the holes cut over the ladders, the lamps along each compartment, the walk boxes (`subDeckBoxes`).

- **The outer hull**: each station a super-ellipse about the axis 2 m under the waterline (3.2 m out to each
  side, 3 m down to the keel, 3 m up), fine at the bow, drawn out to the shafts at the stern
  (`outerHalf`). Over it the free-flooding casing (its deck 1.65 m up, 2.8 m wide amidships, rising and
  narrowing to a flared bow) and the sail (the conning tower's fairing: bridge at 4.9 m, coaming at 6.1 m,
  lower aft over the after platform).
- **The pressure hull**: 5.8 m across from 21 m aft to 21 m forward, coned to 3.4 m at its domes (±28 m);
  the conning tower's own cylinder (2.6 m across) on top. `insideHull` is her dry space.
- **Her decks**: the main deck (−1.6 m) the length of the pressure hull, from the bow: forward torpedo room
  (tubes' breeches, reloads on racks), forward mess (bunks three high, the table), officers' quarters with
  the sound room and radio room, control room (helm, planesmen's station and its two wheels, two
  periscopes, ballast manifold and its board of lights, chart table), after mess and galley, engine room
  (two diesels, a walk between them), motor room, after torpedo room. Under the control room the lower deck
  (−4.1 m: pump room and battery). Over it the conning tower (+1.4 m) and the bridge (+4.9 m); outside, the
  casing deck. Bulkheads with oval doors (a 0.2 m sill to step over).
- **Ladders**, steps a quarter metre up (0.15–0.3 m along: steep, within the walk-through's 0.42 m step):
  lower deck to control room, control room up through the pressure hull's hatch into the conning tower, the
  tower up to the bridge, the bridge down to the casing aft of the sail, and the forward (torpedo loading)
  and after (galley) hatches between main deck and casing.
- **Walk boxes** (`subDeckBoxes`, ~1 050): decks in half-metre slices (a fifth of a metre in the conning
  tower) with the ladders' holes, the pressure hull's sides, bulkheads, steps, the conning tower's and
  sail's walls, the bridge coaming, a toe rail along the casing, what stands on the decks. The hatches'
  lids are doors of the walk body (shut, you stand on them).

## Her hull in the sea (src/physics/floating/subDynamics.js)

A rigid body in six degrees of freedom, the frigate's way (src/physics/floating/hullDynamics.js `mulv`, sim/buoyancy.js
`rot`, `waveHeight`):

- **Archimedes cell by cell**: the watertight envelope (outer hull and conning tower cylinder) in ~3 100
  cells (1 m long, 0.5 m high, four across), each pushing up ρ·g·(its volume under the sea), the sea's
  height over each column from the weather's waves. Deep (every cell under the lowest trough) the whole
  envelope acts at its centre: one force, no cells visited (a dived boat costs almost nothing).
- **Her weight**: the boat dry (ρ·(V₀ − the trim water), so with main ballast blown she floats on her
  waterline) at G, set for a metacentric height of 0.35 m surfaced; dived, G is 0.33 m under the envelope's
  centre. Each tank's water is a weight at the tank, and mass she carries.
- **The water on her** (relative to the current): ahead ½·ρ·CdA·u|u| (CdA 4 m² deep; surfaced 2.7 m² plus
  wave-making past Fn 0.2), a creep at a crawl; across and vertically the long body's cross-flow
  ½·ρ·L·D·(Yv·|U|·v + Cdc·v|v|), its centre ahead of G with way on (the Munk moment); the foils, each in its
  local flow: bow planes, stern planes on their fixed fins, the rudder on its skeg, the sail as a fin (a
  snap roll in a hard turn), lift ½·ρ·A·U²·CL(α) stalling past 26°; yaw, pitch and roll damped. The screws'
  thrust along her axis, under G.
- **The bottom**: four points along her keel meet the bed (a spring, a drag, sliding friction).

## Her tanks, screws, helmsman and orders (src/vehicles/sub/sim.js)

- **Main ballast** (fore, saddle tanks, aft: 226 m³, her reserve buoyancy, ~12 %): vents open, the sea
  comes in as fast as the head over the tank drives it (~20 s surfaced, 12 in a crash dive); blown by the
  air bank (1 600 m³ of free air; what it pushes out shrinks with the sea's pressure, 1 + depth/10 atm), the
  low-pressure blower finishing at the surface. The **regulating** tank is pumped to neutral (the trim
  officer's sums), and at a crawl on the depth itself (she hovers); the **trim tanks** fore and aft by her
  pitch and the stern planes' steady work; the **negative** tank flooded for a crash dive and blown at 25 m.
- **The screws**: diesels surfaced (1.2 MW: ~17 knots), motors dived on the battery (0.25 MW: ~8 knots);
  thrust = power / speed through the water, capped. The battery runs down dived and is charged surfaced;
  the air bank too.
- **The helmsman**: the rudder to her course (the swing checked); the telegraph for her speed; for her
  depth (keel's) the rate she should be going down at, the stern planes to the pitch that gives it
  (±8.6°), the bow planes on the rate; more planes at a crawl.
- **Orders** (`sub.order(kind, arg)`): `course` (degrees, as the frigate's cruise), `heading`, `speed`,
  `depth`, `dive` (bridge cleared, hatches shut, vents opened), `periscope` (14 m: the periscope's head 1.5
  m over the sea), `surface` (vents shut, blow, rise; at the surface the blower, the bridge hatch opens),
  `crash` (bridge cleared in seconds, every vent and the negative tank, full dive, ahead full; levelled off
  at 45 m), `emergencyBlow` (every tank with the bank's air, full rise, ahead flank), `stop`, `hold`.
  Measured: 40 m held within ±2.5 m (hovering at 0.5 m/s within ±4 m); a crash dive to 20 m in ~35 s;
  surfacing from 40 m in ~120 s, an emergency blow from 45 m in ~30 s.
- **Her damage**: past test depth the hull works (it creaks; soundness falls with the excess); at crush
  depth (260 m, less for a damaged hull: × (0.55 + 0.45·soundness)) it gives way (4.5 m² of holes) and she
  floods in seconds. A hole lets the sea in at Cd·A·√(2·g·depth); the pumps take 0.05 m³/s; the flood is a
  weight low in her. An open hatch under the sea floods her. On the bottom flooded, or far past crush depth:
  lost.

## Her torpedoes (src/vehicles/sub/torpedo.js)

53 cm, 7.2 m, 1.5 t: out of the tube on compressed air (11 m/s, a burst of bubbles at the muzzle, a kick
back on her), the motor started after a second, up to 20 m/s (~40 knots) for 4.5 km. Its gyro takes it
round onto its course (~170 m turning radius), or to a point on the target's track (the captain's
intercept from the plot), then straight on; its depth gear to the depth set (a ship's 3.5 m, a boat's 1 m,
a submarine's where she is). A steam torpedo leaves a trail of exhaust bubbles (its track on the sea when
it runs shallow). A homing one searches a ±35° cone ahead to 450 m once armed and turns for the loudest
thing in it. The cone is its munition's seeker (submarine.rig.json, the torpedo's `seeker.fov`: 70°, the whole cone
ahead; `seeker.range` its reach; src/vehicles/sub/torpedo.js `homeCone`), not a number tuned apart.

Armed 30 m out, it strikes what its way passes through: a frigate's hull (src/vehicles/ship/frigateWorld.js
`hullHit`), a boat (its plan and draught: a shallow runner hits, a deep one passes under), a submarine's
outer hull (a magnetic pistol: within 1.5 m). The warhead (280 kg TNT, ~1.2 GJ): a column of water (as
high as it is shallow: the spray's column and the blast's own drawing), the boom; a frigate's side stove in
(src/vehicles/ship/damage.js `hullRammed`, ~2.8 m² under her waterline, most of her soundness), splinters among
her men (`hullStruck`), lifted bodily, her lookouts taking the submarine for a monster and running from it
(`world.seaMonsters`, src/ai/commanders/battle.js; [sea battle](sea-battle.md#the-lookout)); a boat's planking blown
in (sim/boats.js `holeBoat`, `boatBlast`); a submarine holed (near misses within ~18 m by the distance) and
thrown. Measured: a frigate torpedoed founders in ~35 s; a motor boat swamps at once.

## Her crew, her captain and her sound room (src/ai/crews/subCrew.js, src/ai/commanders/subCaptain.js)

- **The crew**: ~40 men at their stations (helm, planes, periscope, manifold, sound room, torpedo rooms,
  engines), the off watch in the messes. Surfaced, the watch goes up: lookouts by the tower and bridge
  ladders, a deck party out of the forward and after hatches onto the casing (hatches open as the first man
  comes to them). Diving, "clear the bridge": every man down the nearest hatch (in a crash dive at a run),
  the last one shuts it; she floods only with every hatch shut. The torpedomen at a tube being reloaded set
  its pace (40 s).
- **Sonar** (every second): what is heard by its noise over hers (a frigate under sail 135 dB +
  15·log₁₀(speed), a motor boat 135, a rowing boat 110, a submarine on her diesels 140 and dived 118 +
  20·log₁₀(1 + speed), a torpedo 160), less the spreading loss and her own noise (her speed; on her diesels
  she is deaf). Through the periscope or from the bridge what is on the sea is seen as far as the weather
  lets. A contact lost a moment stays on the plot half a minute.
- **The captain** (`hunt`, `patrol`, `hold`, `none`): a torpedo heard closing within 1.5 km: evade (hard
  over across its track, ahead full, deep; surfaced, a crash dive). An enemy (another flag,
  src/ai/nations.js): to periscope depth, an intercept course while it is far, then followed 15 s (her
  plot) and a spread of two from the bow tubes (or the stern tube when astern) to points on its track; a
  submarine dived: a homing torpedo set to the depth heard. Holding (`hold`) she does not move to attack:
  her gyros take the torpedoes round up to 90° off her bow or stern; after an evasion she stops again and
  comes back up.

## In the world (src/vehicles/sub/world.js) and you aboard (player/subHelm.js)

- Every `submarine` prop is a boat on `w.subs`, stepped after the frigates (sim/simulation.js). Her decks
  are a walk body with her whole rotation (she pitches as she dives; the walk-through rides with her).
  Inside her pressure hull is dry however deep she is (`w.dryAt`: player/walk.js `inSea` asks it); flooded,
  the water is in her. Her bow wave and wake surfaced, the swirl over her running shallow and the
  periscope's feather, the vents' plumes as she dives, the sea pouring off her casing as she surfaces (the
  spray's events: render/waveSpray.js). Monsters' contacts include her (sim/seaLife.js).
- **Aboard**: from a boat alongside (E: up her side onto the casing, player/boatRow.js) or from the quay or
  the water by her side (E). Her hatches open as you come to them (surfaced).
- **The helm** (E at the helmsman's station in the control room): W/S the telegraph, A/D the rudder, R/F
  the planes (let go: she holds the depth she is at), G flood and B blow the main ballast, 1 surface, 2
  periscope depth, 3 to 60 m, C crash dive, X emergency blow, Space a bow tube at the nearest enemy heard or
  seen (T the stern tube), V the periscope (the mouse turns it; a circular field with its cross), E hands
  her back. The board: depth and depth ordered, speed, course, telegraph, rudder and planes, main ballast,
  air, battery, hull, tubes and the sound room's contacts.

## Her drawing (render/submarine.js)

- **Outside**: one smooth hull (170 stations of 56 points) in the library's painted steel, light grey over
  her waterline and near black under it, with the water's colour over what is under the sea
  (render/waterSurface.js `addUnderwater`); the planked casing with its rows of flooding holes, the flared
  bow; the sail with the bridge, its binnacle and torpedo sight, the after platform's rail, the periscope
  standards; the deck gun; the jumping wires; bollards; the tubes' muzzles. What moves: bow and stern
  planes and the rudder as her planesmen and helmsman have them, the two bronze screws turning, the hatches'
  lids, the tubes' outer doors, the periscopes raised at periscope depth, her ensign surfaced. The planes,
  rudder, screws and hatch lids come from the library object ships/ships/submarine (`subParts`: each part
  about its pivot as the file has it, the fixed fins ahead of the stern planes sized as a stern plane's
  foil; drawn empty and unculled till the file is in, the scene ready once it is); her hull with its holes,
  her inside and her crew are drawn from this code.
- **Inside** (within 70 m of the camera): the pressure hull's inside painted cream on its frames, tread
  plates, bulkheads and their oval doors swung open, ladders, each compartment's fittings, pipes and cable
  runs along the deckhead, lamps: white surfaced, red dived (flashing red when she floods); three of the
  view's lights at the lamps nearest the camera inside her. The reloads on their racks (as many as are
  left), one swung across and run into its tube while it is being reloaded.
- **Her crew**: the instanced figures (render/crowdFigures.js) at their stations, walking the decks,
  climbing the ladders (the climbing pose), on the bridge and the casing.
- **The world's** (`SubmarineFx`, a renderer of the view's as the kraken's is): the torpedoes running
  (instanced, and the reloads racked inside her: their look is the library object
  vehicles/military/torpedo, read by `torpedoLook` (centred, faceted), the scene ready once it is in); the
  bubbles (screws' wash, tanks blown and vented, torpedo trails, the launch's burst, a leaking hull, the
  blast's gas: rising, wobbling and growing, gone at the surface); an explosion's flash, the white dome on
  the sea and the column of water falling back; a torpedo's track as patches of white water riding the
  waves (`Track`, on the open sea's drawn surface). Inside a submarine's dry spaces the sea is not drawn;
  under the sea (not inside one) the view is the water's murk, darker deeper.

## Cost

Her step alone ~0.1–0.4 ms at 0.1 s surfaced in a sea (the cells and the waves' columns), almost nothing
deep (one force); the submarine scenario's whole step (two submarines, a frigate and her crew, a boat, a
100 × 50 × 100 m place) ~20 ms in node at 0.2 s. Her drawing: ~132 000 triangles inside and out.

Tests: test/submarine.test.js.

## Limits

- Not yet seen in the browser (her drawing runs in node without errors): the shots surfaced, diving, under
  the sea, a torpedo run and hit and her decks are still to be taken.
- A frigate's guns do not fire at her surfaced, and the frigates' lookouts see her only once she has
  torpedoed one of them (then they run: `world.seaMonsters`). No depth charges, no deck gun firing, no
  snorkel, no decoys.
- Her crew are the instanced low-poly figures (no full figures, no hauling pose at a reload); men are not
  left on deck when she crash dives (you are, if you stand there: swim).
- Her hull's damage is not drawn (no holes, no dents) and a flooded compartment is not drawn as water
  inside her.
- The torpedoes' trails and her bubbles are the drawing's own particles (not the spray's); the explosion's
  column is drawn twice over (the spray's and the blast's own). A torpedo's track is patches of white water
  riding the waves, not foam in the sea's own shader.
- The ocean is hidden whole while the camera is inside her dry spaces (up an open hatch you see the sky, no
  sea). Under the sea the murk is the scene's fog (no god rays, no caustics on her hull from below).
- Her casing's flooding holes read as rows of dark dashes from afar.
- Not placed in the Fantasy world's bay (an 18th-century world); only `?scenario=submarine`. The
  walk-through is stopped at the place's edge: aboard her you walk only while she is within the place's
  100 m.

## History

[PLAN3 BS](../../plans/history/plan3-ba-bz.md#phase-bs--the-submarine),
[GW](../../plans/history/plan3-gr-hb.md#phase-gw--the-ships-and-the-sea-from-their-files-filesships)
