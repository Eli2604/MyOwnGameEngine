# Tests for tonight: what needs a person at the GPU laptop

The checks a headless run cannot do: motion judged by eye, the editor used by hand, GPU timings. The automatic ones
(the full suite, the Python tests, the scripted checks, every scene loading and drawing) were run on 2026-12-23: their
results and the full list as it was are in [the 2026-12-23 run](history/test-tonight-2026-12-23.md). When a check passes,
strike it here and from [FEAT-231](PLAN.md#feat-231) (scripts/planSync.data.mjs, then `node scripts/planSync.mjs`); a
failure becomes an item in [the plan](PLAN.md).

Start the page server first: `npm run serve` (port 5173). Every URL is on `http://localhost:5173/`.

## Readiness on the GPU

- `?scenario=fantasy`, `waterWorks`, `reef`, `petYard`, `motocross`, `officeMovie`: does `fire.sceneReady()` reach
  `ready` (headless, `surface` stayed false)? Fantasy also `files: true` with its insects and monkeys.
- `?scenario=reef`: draw calls and GPU ms with the fish, above and below; the swarms scattering.
- Fantasy's opening view: the shore by the jetty as voxel steps and the middle house coarse (smooth on Dec 17): what changed.
  Still open ([FEAT-279](PLAN.md#feat-279)): in the console `fire.places.around()`, `fire.view.scenery.stats` and, for the
  place the house is in, its `level` (`[...fire.view.scenery.items.values()].map((i) => [i.name, i.level])`: 0 full,
  1 coarse, 2 stand-in) and the quality tier (Settings): note them with where the camera stands.

## Faces close up (faces.html)

- `?quality=high&dist=0.35` out to `dist=3`: the lashes must not shimmer as they get small.
- `?quality=ultra&jaw=0.6&tongue=0,1&tongueSet=snake`: the snake's tongue from the lip's corner (seen headless: still so): tune.
- The mouth's inside at `jaw=0.8` (mostly black), the ogre's tusks, the switch from the teeth strip (a pop?).
- `?expr=surprise` and `faceLab.pose({...})`: a held pose lets the lips go, the lids follow.

## The ICT head (WP-HEAD, AAA-1 step A5)

Since WP-HEADP (below) the ICT head is the default: drop `&head=ict` from these; `&head=sculpted` shows the old head.

- `faces.html?quality=high` beside `faces.html?quality=high&head=ict`: the new head's proportions, the default man's
  look (lean, bald, the brow ridge, cheekbones, deep-set eyes, jaw and chin, the neck); no seam or gap at the neck.
- `…&head=ict&expr=surprise`, `expr=pain`; `…&head=ict&say=Good+evening`; `…&head=ict&look=0.3,0.1`: the
  lids, brows, mouth and eyes follow; the eyeballs stay in their sockets.
- `…&head=ict&jaw=0.6`: the teeth and tongue inside; `…&head=ict&jaw=0.8&teeth=pirate` (the set's shade, gaps and gold by slot).
- The face sliders (chin, jaw, face width, ears, forehead, nose length) on `head=ict`.
- `…&head=ict&dist=1.5` out to `dist=3`: the sculpted head comes back below the close rung (a pop?).
- `rig.html?head=ict`: the soldier's head at the close rung (his headset hides with the old face).

## The realistic head everywhere (WP-HEADP, FEAT-248, FEAT-254, FEAT-255)

The ICT head is now every figure's default (`head=sculpted` for the old one; `head=ict` is no longer needed).

- `faces.html?quality=high`: short hair, brows and beard sit on the ICT skull (not inside it, not floating); lashes on
  both lids, the upper curling up; a blink takes them with the lid. `&hair=none` bald, `&hair=long`, `&hair=beard`.
- The face at rest (`faces.html?quality=high`, a minute): only blinks, a slow breath and a small glance now and
  then; the nose, ears and mouth still; the head nearly still. (The numbers: the Rig's Tuning, human.rig.json groups face
  and idle.)
- `faces.html?quality=high&dist=3`: the chin whole (it was sheared); drag to orbit round him, the wheel nearer or further,
  a double click back; the **Turn** slider turns him; `&turn=90`, `&pitch=20`. His hands: a relaxed curl, more
  toward the little finger, the thumb by the index.
- `faces.html?quality=high&n=4&dist=2.5`: four figures; then the Agent tab's **Looks · Head** (or the assistant:
  `setAgentLooks { name, looks: { face: { head: 'female' } } }`) for female, older, younger, broader, leaner: they look as
  named, the face sliders still work on top.
- Distance: `?quality=high` in a scene with people walking away from the camera (e.g. `?scenario=portCity`): no pop
  between the close and near rungs (the near copy is still: no blinks), the sculpted head only on far figures.
- The Groups editor's **fire team** example and a scene's soldiers: the ICT head (helmets, glasses and masks fitted to
  the old head may clip it: note where).
- `rig.html`: the top bar's **View › Overlays**: Boxes, IK handles, Bones, Ghosts, Motion paths switched off and on;
  reload the page: the choice kept.

## The ICT head's faults (WP-FACE, FEAT-283 to FEAT-291)

The info line now shows the FPS. All on `faces.html?quality=high` unless named.

- FEAT-283 `&dist=0.6` out to `&dist=2`, then `&expr=joy`, `&expr=surprise`: the nose and the ears all but still (the
  ears no longer pulled by a smile or the jaw, nor shaken as he moves); the lashes grow from the lid's edge (no band
  standing off the skin), the lower ones fewer and finer (no mascara line).
- FEAT-285 `&dist=2&turn=180` (from behind) and `&turn=90`: the neck goes into the shirt's collar, no stand behind it.
- FEAT-286 `&jaw=0.6&tongue=0,1`, `…&tongueSet=snake`, `…&tongueSet=dragon`, and `&head=sculpted&jaw=0.6&tongue=0,1&tongueSet=snake`:
  the tongue lies over the lower lip, never through it; inside the mouth the gums, the cheeks' inside and the floor
  are dim pink, darker further in (it was black but the tongue and teeth).
- FEAT-287 `&expr=surprise` (the forehead's lines), `&expr=joy` (the crow's feet beside the eyes, the folds from the
  nose), `&expr=anger` (the frown between the brows): each comes with its expression and goes; none on the eyes or lids.
- FEAT-288 the **hoot** and **joy** buttons: the lips' colour goes out with the lips.
- FEAT-290 `&hair=none`: the forehead's lines faint at rest; `&hair=none&n=4&dist=2.5`: the heads not perfectly
  symmetric and not the same (a lump here, the nose a little aside, one ear higher).
- FEAT-291 `&n=4&dist=2.5` and `&n=8&dist=3.5`: different people: men and women (a woman's body and head), different
  noses, ears, eyes and mouths, hair styles (short, long, ponytail, bald), lashes, beards; freckles, earrings or a
  tattoo on some. `&person=0` for the old identical men; `&sex=woman` all women.

## Real hair and beards, whole hands (WP-HAIR, FEAT-289, FEAT-284)

All on `faces.html?quality=high` (and once each on `quality=ultra`); turn him with the **Turn** slider or `&turn=180`.

- FEAT-289 `&hair=long&dist=0.5`, `&dist=2`, `&turn=180`: hair, not straw: many fine strands in locks from a centre
  parting, close on the skull (no helmet of hair round it), falling past the ears to the shoulders and down the back;
  the front swept to the sides, the face clear; on the shoulders and back it lies on them, never through the coat. Its
  colour his hair's, darker at the roots, the tips thinning out. Wind: none on this page.
- `&hair=longWoman`, `&hair=bob`, `&hair=curly`, `&hair=ponytail` (with `&sex=woman&person=1` for a woman's head and
  body): a side parting falling to the shoulder blades; a bob to the chin; curls in ringlets to the shoulders; the hair
  drawn back to a tie behind and hanging from it. `&n=8&dist=3.5`: women with these styles among them.
- `&hair=beard&dist=0.5`, `&turn=40`, `&turn=90`, and `&hair=beard&jaw=0.6`: the beard on the jaw, chin, cheeks and the
  upper lip, the lips bare (no hair on or over them), the open mouth open (no beard across it), the sideburns ending
  in front of the ears; it moves with the jaw. The old jaw shell of the sculpted head no longer shows over it.
- FEAT-284 `&dist=1`, then `&dist=0.6&pitch=-30` (looking at his hands): whole hands; the fist's fingers curled at
  three joints each, no spikes or webs from the fingertips back to the palm, the right index as long as the others
  (it was a claw), the thumb apart from the fingers. The hair at `&dist=1` sharp strands (not a blur), at `&dist=3` a
  little thinner, not a flat slab.
- What to tell: where hair still goes through the coat or the shoulders (`&turn=` the angle), where the beard's edge
  sits wrong (lips, ears), and whether the strands look like hair or like plastic.

## The 2026-12-24 answers' follow-ups (WP-ANS, FEAT-247, FEAT-256, FEAT-268)

- `?scenario=portCity` (the harbour): the stacks stand on the land's blocks 5 and 6 as before; in ⛰ Terrain move
  block 5 of the coast and reload: its stacks go with it.
- The editor's 🧍 Rig › Agent section: **⭐ Save as preset**, then **New agent…**: "Preset: Name (yours)" offered; a
  new agent from it looks as the saved one.
- The assistant: "what are the frigate's tuning numbers for the sails?", then "set sail.tornSim to 400": the Rig's
  Tuning section shows 400 at once.
- `?scenario=seaBattle`: tear a sail by shot, then pull the camera back to 300–600 m: the torn sail still flaps
  and hangs torn (it was laid flat at mid distance).
- `?scenario=portCity`: the side streets visibly quieter than the avenues; ⛰ Terrain › 🏙 City life: "cars as flow
  beyond" 300 m (the near cars further out), the buses on a timetable from 07:00 to 20:00 every 30 min; the assistant:
  "make the side streets busier", "cars run as flow beyond 200 m".
- `?scenario=spellHall`, 🎬 film pane: no "New spells in the skill tree" while every magic node has its beat; give a
  scene a new magic node (or delete a `spell:` beat): the entry offers **✨ + Add the beats of …**, the beat plays.
- `?scenario=campNight` (or a group with the campfire set-up): at night one man sits by the fire on watch, the rest
  asleep; fire a shot: the camp up; two quiet minutes later back to the routine.
- 📦 Objects: **New** is a small dialog (as high as its content); **⤒ Import…** opens its own dialog and shuts when
  the file is in.
- `faces.html?quality=high&lashes=mh&brows=mh` against `lashes=own&brows=own`: choose the set (FEAT-268 (1)); the
  Rig sculpt › 😀 Face › Head "female": the woman's body comes with it (3).
- 📖 Story › Factions: Spain and France allied; 👥 Groups › a group's Faction; two allied groups side by side do not
  fight (5), (6).
- The container crane in the Rig (its rig item): the Boom key at 1.4 raises the boom (7).
- `?scenario=officeMovie`: the laser in the dusk and the rain a faint soft glow at most, in the smoke a soft drifting
  glow (dust in a sunbeam), never a hard line; the dot always (8).

## Motion, by eye

- **Deer and horse** (`?project=pasture`, Edit world › 📦 Red deer, 📦 Horse): walk, trot, gallop as one animal.
- **The bow** (`?scenario=petYard`, the archer at x 34, z 29.5): the full draw to the anchor under the jaw.
- **Trees** (`?project=pasture`): none floating at 16.5 m; Terrain › Lower/Raise under an auto tree (apeGlade, riverBank).
- **Marks** (`?scenario=winterMorning`): boot prints a stride apart, the car packing snow only under its wheels;
  `?scenario=motocross`: no line of lumps behind the bikes; armourRange's tracks; a dog's and a horse's prints.
- **Water** (`?scenario=waterWorks`, 2 minutes): the undershot wheel ~4 rpm, the overshot ~9, the gate bursting and reclosing.
- **Coats** (`?scenario=petYard`, `wildlife`, `winterMorning`): mud and wet where they touched, drying, snow on backs
  (rainyYard has no animals: its check is the rain on the car and the ground).
- **Forces** (Rig workbench › the human › Hit it › Forces): sideKick tears the cotton sheet, holds on the sail; shove
  bursts the balloon; a dragon and a helicopter at 30 m/s wind blown off, at 10 m/s holding; a fighter's side kick after a Rig edit.
- **Flights** (`?project=airfield`): the jet at 08:00 pushing back, taxiing, taking off; the helicopter at 08:05; the far arrows.
- **Traffic and routing** (`?scenario=portCity`): 🚆 Routing: a road's density and mix, live counts in Play.
- **The ship and the films**: see [FEAT-241](PLAN.md#feat-241) and [FEAT-242](PLAN.md#feat-242) (the user's own list).

## Brushes, walk-in start and Focus everywhere (WP-BRUSH)

- `?scenario=catacombs`, Edit world, ⛰ Terrain: 📍 Walk-in start on the rock over the galleries (and with ✂ Cut away on,
  on a gallery floor): the marker on the floor under the roof; ▶ Play walks in there; save, reload: kept.
- The same scene: ▲ Raise, ▼ Lower, 🖌 Paint (water, lava, snow), 🌋 Lava stream, ❄ Snow field, 🦋 Swarm on a gallery
  floor with ✂ Cut away: each stroke shows (molten lava glowing, snow lying, insects); ▼ Lower on the bottom row and
  🌲 Plant say why they cannot apply.
- `?scenario=fantasy` in the smithy (an interior) and on open ground: the same brushes; 🌿 Ivy and 🪨 Boulders in the
  "On objects" group over a wall; right-click a house: 🌿 Grow ivy over it, 🪨 Boulders against it.
- `?scenario=kraken` (the kraken at night), Edit world: ⌖ Focus on the frigate as she sails and on the kraken (under
  water and risen): the whole of it in the view, the camera outside her hull; a person and a building in another scene.

## The climbing gym, next (WP-GYM2, FEAT-306)

- `?scenario=climbGym`, evening (18:30): the corner slab's face in the hall, nobody climbing half
  inside the back wall.
- The climbers: climbing shoes, harness (on the rope walls) and chalk bag; no soldier body, boots, scarf
  or headset; their looks differ. On the street the same people without the gear.
- Walkers round the benches, lockers, desk, counters, the training frame and the tables, not through them.
- A belayer: the guide hand on the climber's rope above the device, the brake hand below, the rope drawn
  through both and the hands stroking as rope is taken in or given.
- The high walls' foot: waiting climbers and belayers spread out, not in one knot.
- A climber falling on the rope: he hangs a few seconds, tries again, after three tries calls "Take!" and is
  lowered slowly to his feet; never jumps to the ground.
- 🧗 Routes on a high-wall climber: his holds, start tape, top anchor and quickdraws shown as on the
  bouldering wall.

## The editor, by hand

- Groups: the Home picker, ◩ New place, the green outline, undo; Terrain › ◩ Areas › + Place.
- Game logic: the rule graph (drag, wire, palette), an endless loop shown stopped.
- Terrain › 〰 River: lay a stream, its kinds and widths, + Structure at a waypoint (sluice, weir, wheel, lock, culvert), Ctrl+Z.
- 📦 Objects: every entry with its notes; the assistant's `splat { object, fluid: "wine", side: "front", wait: 5 }`.
- `?scenario=armoury`: the sitters each dressed as his agent (WP-KITS, below); `?scenario=portCity&deploy=harbour`: the cranes lift, a vessel berths.
- `?scenario=droneCamp` / camp.html: the tents 6 × 5 m and 5 × 3.6 m, walls 1.9 m, the crew tents clear of the panel.
- Rig workbench › Weapons › Blowpipe: blowTake and blowShot; a ninja's dart on an unaware guard.
- showcase.html: each new card opens its scene; its How to ▸ opens its topic.

## Port City and the airport baked into objects (WP-CITY, FEAT-269)

- `?scenario=portCity`: the city as before (streets, blocks, buildings, the station, the bus, the cars), now from the
  scene's data. In the editor's ⛰ Terrain panel the city's terrain lists its avenues, streets and the two rail tracks in
  the 🚆 Routing pane; its blocks and park are its areas. Opening is no slower than before.
- The harbour: the container ship is one library object (hull, superstructure, funnel, cell guides, containers stacked
  on deck), not voxels; the trains on the quay are a shunting loco and container wagons with containers; the yard and road
  light masts are objects. Click each: it selects as one object. (The ship stands still on the water: it does not float
  on the water sim yet.)
- `?scenario=airfield`: Westfield has a terminal (glazed, three doors on the landside, six gates to the apron) and a
  parking tower behind the landside road with a bus stop and a rail link with its station; runways, taxiways and the
  apron are paved ground. The flights still push back, taxi, take off and land as before, parked at the same gates.
  Walk into the terminal: the check-in desks, security, the shops and the food court on the mezzanine.
- The editor: place a *City streets* object on a terrain-less scene and use **🏙 Bake city into the scene**; on a scene
  with a procedural airport (an airport stop on an air route), **✈ Convert the airport into objects**: one undo step
  each, Ctrl+Z puts it back.
- The new library objects need their pictures (the integrator's bake).

## The region: three cities, their airports, trains, buses and a ferry (WP-REGION, FEAT-272)

Tests (node, all pass): region (5), airportConvert, airports, airportsWind, airportObjects, cityBake, transportRouting,
transportService, transportServices, scenes, srcLayout. Run with `npm run dev`. The page: [region.md](../engine/world/region.md).

- `http://localhost:5173/?scenario=region`: you start at 07:45 on a Friday at Port City Airport, looking over its terminal,
  apron and runway. In the scene list (Other examples) it is **The region: three cities, their airports, railways,
  roads and a coast**.
- The airport: the terminal, the parking tower behind the landside road, the bus stop and the rail station at it; the
  runway, taxiways and apron paved. Flights (RA 100 to Saltmere, RA 200 to Eastgate on the hour and half hour, RA 7 a
  helicopter): a plane at a gate, pushed back, taxiing, taking off west; one landing and taxiing to a gate. Speed up
  the clock (the sky panel's time speed) to see several.
- The travellers: near the terminal (within about 140 m of you), people walking from the stop and the parking tower in
  at the doors, to the desks, through security, some into the shops, then to the gate a plane stands at and out to it
  when it boards; after a landing a group walks out of a gate and away to the tower or the stops. Cars (sedans) drive
  up the landside road into the tower, up its ramps and park on a deck; later some drive out.
- Walk or fly south and east: Port City (as in `?scenario=portCity`), the country, Eastgate (inland) and Saltmere (a new
  city, its buildings new library objects without pictures yet), each with its airport north of it. Trains on the Coast
  Line between Port City and Eastgate and on the spurs to each airport's station; buses between each city's centre and
  its airport, coaches between the cities; the ferry between Port City's and Saltmere's harbours on the sea.
- In a city of the region (Port City, Eastgate, Saltmere): people walking and cars driving within a minute (the node test
  sees it: test/region.test.js). If they stand still here too, it is the Port city's fault (FEAT-292), not the region's.
- ⛰ Terrain › 🚆 Routing pane on an airport: the lines (RA, R1–R4, X1–X5, F1) with all their stations, including those
  in the other places.
- Tell me: does it open (how long), are the places at one ground height (no steps at their borders), do the flights,
  trains and buses run to the timetable, do the travellers and cars look right (they walk in straight lines and take
  the lift as a jump: known), and the frame rate at the airport.

## The crossbow's string (WP-XBOW, FEAT-198)

- `?scenario=armoury`, the crossbowman behind his pavise: his crossbow carried cocked, the string from the prod's tips
  back to the latch, a bolt in the groove against it; the prod flat across the stock's front (it stood up over it before).
- A crossbowman shooting (in the armoury's fight, or any agent with the crossbow in his hands against an enemy more than
  4 m off): at the shot the string snaps forward to the tips' line and quivers, the bolt is gone; about a second later it
  is drawn back to the latch over 2.4 s, the prod's tips bending back a little, and a bolt appears. Too fast or slow:
  the crossbow's `draw.*` in the Rig (bows.rig.json).
- The string reads as a thin cord at a few metres (not a line that vanishes), on the bow too (`?scenario=petYard`'s archer).

## Sails, cloth and skins tearing in the world (WP-TEAR, FEAT-201)

The user's check before FEAT-201 closes.

- Tests: sailTearWorld (9: the storm, the sea battle), rigTear, sailTears, frigateSails, frigateBattle, frigateTactics, frigateBoarding, frigateSeaDamage, kraken, krakenForces (its golden: the kinds now include `sailTorn`), rigTuningMoved (the three new `sail.*` keys in its fixture), closeCombat, softBodies.
- **The storm**: `http://localhost:5173/?scenario=krakenStorm` (night, 21 m/s, rain; the pirate frigate under all plain sail). Within the first seconds, with the camera near her (the cloth is simulated near the eye): her fore and main topsails and main topgallant split at their middles, and the tears run across the cloths to the bolt ropes; the sail blows out and its rags flog. The ship's log/events say "splits right across and blows out". Her courses, the jibs and staysails hold. Then the kraken comes up and its arms climb her masts: where an arm hauls across a sail, it tears (the event "the kraken's arm tears through her canvas"). Look for: no sail torn before the wind's first seconds; the tears in the drawing where the cloth parted (not a shader pattern far off); she slows as her sails go.
- **The sea battle**: `http://localhost:5173/?scenario=seaBattle` (8 m/s: no sail splits by the wind). Follow one ship once they engage (a few minutes in): a ball through a sail leaves a hole where it went through, and the threads round it part; a ship firing at the rig (a pirate or the French, or a captain ordered to `dismast`) fires chain shot. Look for: holes at the place the ball crossed the cloth (not always at the sail's foot); torn sails drawing less; a ram (if one rams) tears the sail its jib boom drives into.
- **Reefed holds**: in the storm scene, reef a topsail to half from the console as the page opens (`world.frigates[0].ship.sails.mainTopsail.setTarget = 0.5`, the world as the console exposes it): that sail does not split. (The Rig workbench's ship weather has no gust: no sail splits there.)
- **A missed blow into cloth**: place two fighters (a fight pair) beside hanging laundry (`?scenario=laundry`, add them in the editor): a missed kick that goes into a sheet tears it (the close-combat event "– into the cloth: it tears"). The console free of errors from sim/closeCombat.js.
- Save the game in the storm after a sail split, load it: the sail as torn as it was.
- **The intro film** (`http://localhost:5173/?scenario=intro`, FEAT-241 (3) and (4)): in the night beat our ship's square sails fill from aft (not aback: she was braced for the departure's wind before); the topsails split in the gale. Close on a sail: aback it lies against its mast, not through it; a torn piece falls on her deck or hangs down her side, not through her hull. The pirates' bracing: see WP-FILM1 below.

## WP-FILM1: the intro's faults (FEAT-241)

The user's check before FEAT-241 closes. `http://localhost:5173/?scenario=intro` (jump to a beat from the console:
`fire.intro.jump('departure')`, `'pirates'`, `'kraken'`).

- Tests: frigateClimb, frigateHullUnderWay, crewBraceQuarters, frigateCrew, frigateCrewFeet, crewMachines, filmGolden (the intro's pirates and kraken recorded again), filmScript, filmActions, frigateDrawingGolden (the sea battle's track recorded again).
- **The climbers** (the departure beat, as she makes sail; or `?scenario=frigate`, key 1: set all sail): close on a topman going up the ratlines on each side. Look for: his hands and feet on the rungs (not in the gaps or a hand's breadth off them), his left hand on his left side on the starboard ratlines as well as the port, his elbows and knees bent out to his sides and back from the shrouds (not crossed in front of him); on the topmast ratlines too; over the top rung his hands on the shrouds. Not yet: the futtocks and the topgallant shrouds have no rungs to grip.
- **Her hull as she sails out** (the departure beat): follow her out of the harbour and on at sea (the night beat). Look for: her planking whole at the bow and the stern all the way (nothing missing, no seeing through her ends); the same far off.
- **The pirates' bracing** (the pirates and kraken beats): once they beat to quarters, their yards come round for the wind within a few seconds of a change (not braced for the old wind, aback); their guns still manned (the men back at them after the braces). At `?scenario=frigate`: key 7 (quarters), then key 3 (brace to the wind): the yards come round at once.
- **The end title**: skip the film (Esc): you walk in at Wreck Point ("Wreck Point" said), the skip button reads "Skip intro ▸▸ (Esc)" (both from the film's data now).

## Traffic on every road, the density slider, the city's cars on the flow model (WP-TRAFFIC2, FEAT-238)

- Tests: `routeTraffic`, `roadTrafficHook`, `transportRouting`, `cityFlow`, `cityLife`, `cityFromFile`, `crowdAvoid`,
  `crowdPaths`, `railRiders`, `transportService`, `carDynamics`, `portCity`, `routeNet`, `srcLayout`; `cityPolice`,
  `cityPursuit`, `riots` (known failing on main: compare with main's failures, not more).
- `?scenario=airfield` (or any scene): ⛰ Terrain › Polyline › ⛙ Route, draw a road of 4 lanes ~800 m with an open end
  at each side, Enter. Play: vehicles come in at both ends with nothing set (the defaults: every road has traffic).
  Stop; 🚆 Routing › Road traffic: the road listed with "(the defaults)", its slider at × 1.00. Drag it to 0: "none";
  Play: no vehicles come in. Ctrl+Z: back to × 1 (the defaults) and traffic again. Slider to 2: about twice as many.
  Untick *traffic*: none; tick it: the × 2 is back. The same two controls in ⛰ Terrain › Polyline › Routes in this
  terrain (the road picked): *Traffic (off: none)* and *Traffic density*.
- In Play with the 🚆 Routing pane open: move the slider: the change is live (no restart), one undo step.
- Draw a crossroads (a 4-lane road west–east and a 2-lane one north–south meeting it): near the camera, the cars
  turning left gather in the inner lane, those turning right in the outer, in the last 150 m before the junction.
- `?scenario=portCity&deploy=city` at 08:00: the city's cars drive as before near the player (lights, crossings,
  parking, the buses at their stops, the police); walk to a corner of the city: the far cars still move, stop at red
  lights and park (they are flow now: no jumps when you come back near them); on a two-lane avenue near you some
  cars change lane, eased across (no sideways jump). The 🚆 Routing pane in Play shows queues named `avenue <n>` /
  `street <n>` from the city's streets.

## Airports: the airliner, the runway's end by the wind, a placed airport (WP-AIR2, FEAT-238)

- Tests: `airportsWind`, `airportObjects`, `airports`, `transportRouting`, `transportServices`, `libraryLayout`,
  `rigWorkbenchItems`.
- `?scenario=airfield`, Play from 07:55 (the scene's wind: 4 m/s blowing towards 20°, nearly along +x, the way to Eastholm):
  the planes are the library's airliner (white, a blue fin and cheat line, engines under the wings, gear down on the
  ground), nose first, wheels on the runway (not floating, not sunk); at the stands the nose stops short of the terminal.
  At Westfield each pushes back, taxis to the runway's end towards Eastholm, rolls **away** from Eastholm (into the
  wind), climbs out and turns back after ~2 km; at Eastholm they come in past the field on a downwind leg and land
  heading back the way they came. Far off they are arrows.
- The wind: set the weather's wind towards 200° (blowing back from Eastholm) at 6 m/s and wait a few minutes: the next take-off rolls
  towards Eastholm; nothing flaps while you swing the wind ±20° around 110° (across the runway). A flight already in the air when the
  wind turns comes round the field to the other end (a wide circuit) and lands into the wind.
- The taxiways at a distance (300 m–1 km, looking down at a slant): yellow edges and grey surfaces clean where taxiways
  meet and at the corners (rounded, no notches, no shimmering blotches); the short taxiways out to the runway at its exits
  and ends; the stands and apron not flickering through each other.
- A placed airport: in a large terrain scene, Edit world › + Add › From 📦 Objects › Buildings › Airport › **Regional
  airport**, place it, turn it 30°: its terminal, five jet bridges and tower stand there; in Play (or the 🚆 Routing
  pane's view) the runway, taxiways, apron and stands are drawn on the ground beside it, turned with it. In 🚆 Routing it
  is a station ("Regional airport"); make a line (Plane, every 30 min) from it to an airport on a drawn air route: the
  airliner pushes back from a stand by a jet bridge, taxis, takes off into the wind and flies to the other airport.

## A group's rally point as a campfire or a military camp (WP-CAMP, FEAT-251)

- Tests: `homeCamp`, `placeAreas`, `assistant`, `terrainMode`.
- In a scene with a terrain (a new scene, + a terrain 80 × 80 m): ⛰ Terrain › ◩ Areas › **+ Place**, then in its
  **Home set-up** folder pick **Military camp**: after the rebuild the camp stands round the area's middle: the fire in
  its stone ring, four logs round it, three crew tents and the command tent with their doors to the fire, crates,
  sacks and barrels, a woodpile, a floodlight pole, two sandbag posts 14 m out looking away. Everything on the ground
  (not floating, not sunk), nothing in a tree. The orange ring and cross on the ground at the rally point.
- Move the rally point (x 6), turn it 45°: the camp follows in one rebuild; Ctrl+Z brings it back in one step.
  **Pieces moved** `2.0: 2 0 20` moves and turns the first tent; `6.0: off` takes the barrels away. Plant trees on
  one side (Plant brush) or put a lake there: the pieces in the way move round (the line under the folder says which)
  or are left out. Save, reload: the same camp. Pick **Campfire**: a fire, three logs, a woodpile; **None**: gone.
- The group: place a soldier squad on patrol (or a 👥 group placed with its Home the place). ☁ Weather › time 23:00,
  Play: two men walk to the posts and stand looking out, the others go to the tents and lie in them; at 07:00 and
  18:30 they sit on the logs eating, in the evening talking and drinking round the fire, lit at dusk (real flames);
  by day they patrol the place. Fire a shot near the camp at night: they are all up at once and the squad AI has them.
  Walk up to a post from outside in front of a sentry: the same.
- The assistant: "set up the place Home as a campfire" (`setHomeSetup`): the folder shows Campfire, one undo step.

## The services: hourly buses, the calendar, ferries by the voyages, trams, ferries and boards (WP-TR2, FEAT-236, FEAT-238)

- Tests: `transportServices`, `transportService`, `transportRouting`, `transportRoutes`, `airports`, `voyages`,
  `cityLife`, `cityFlow`, `portCity`, `rigWorkbenchItems`, `rigIndex`.
- `?scenario=portCity&deploy=city`, clock running from 06:45: each of the two buses stands at its first stop until
  07:00, then goes round once and waits there again for 08:00 (not round and round); none leaves after 23:00 (set the
  clock to 23:30: they stand until 06:00). Residents still take a bus now and then, not walking past a stop where one is
  standing for its time.
- The calendar: in a scene with a weekend-only line (🚆 Routing), set the sky's date to 3 January 2026 (a Saturday): the
  line runs; 2 January (a Friday): it does not.
- A ferry line by the voyages' boats: in a scene with a sea (`?scenario=fantasy` is a world of places: use a single
  scene with sea, e.g. a terrain with water), draw a ⛴ Sea route ~600 m over deep water, put a 🚏 pier at each end, make a
  line (Ferry, every 30 min, there and back). Play: a motor launch at each pier; on the half hour each casts off and
  sails the drawn line to the other pier, lies there until its next time; it rocks on the waves and is steered (not
  slid). The 🚆 Routing pane's Departures for a pier show the times; Live counts do not count the boats as the
  service's own. In the editor (not Play) *show in the view*: the line drawn as the library's 40 m ferry instead,
  its hull down to its waterline, the right way round (bow first).
- A tram: draw a ⛙ Route (road) with three 🚏 tram stops and a Tram line every 10 min; *show in the view* and Play:
  three sections in a row following the road round its curves, bow first, wheels on the road (not floating, not
  sunk), the windows dark bands and the end screens at front and back.
- Departure boards: in Play (or *show in the view*) a board on two posts stands beside each station, a few metres to the
  side of its route, its screens facing across the road; close up the screens read the station's name, the clock and
  the next four departures (amber; late ones "+n min" in red), and change every ~5 s with the clock. Both sides
  readable, not mirrored. Watch the frame time with a dozen stations: no hitch every 5 s.
- The way between routes: two roads that cross, a bus stop on each, one line through both: the bus turns at the
  crossing and follows the second road (it does not cut across the field); its timetable in the routing pane is longer
  by that way.

## Ground traces from every rigged motion: the Rig's View › Ground (WP-TRACE, FEAT-246)

- Tests: `groundTraces`, `groundView`, `groundMarksOne`, `rigWorkbench`, `snowLie`, `mud`.
- Rig, a man (human), a walk clip: View › Ground on, Snow, depth 30 cm: his boot prints a stride apart, left and right,
  deeper at the toe when he runs; the depth slider makes the snow higher (the bed thicker, the prints on it). Mud, then
  Sand, Grass, Wet ground, Dust: ruts with a berm in mud, grass laid flat, dark marks on the wet ground, dust off the
  dry. The readout shows the soil, its depth, his parts at the ground and the ms a frame. The stage's floor does not show through a soil bed.
- *Traces of*: Horse pulling a cart (hoof prints between two wheel ruts, the cart's two ruts a wheel base apart),
  Man and his football (the ball's thin trail in the snow, kicked ahead), Man pushing a crate (the crate's wide drag
  band, the man's prints behind it on his toes), Rider (the horse's prints deeper than alone); the stand-ins move the
  right way round, the bed follows them.
- Not offered: a fish, a whale or a boat (the View shows *Ground: not here*); a jet; the dragon flying (offered when it
  walks). Switching items keeps each one's soil and depth.
- In the world: `?scenario=winterMorning`: boot prints as before (slightly shallower on settled snow: the new snow law);
  a horse with a rider leaves deeper hoof prints than one without.

## The office raid's faults (WP-FILM2, FEAT-242)

`http://localhost:5173/?scenario=officeMovie`, played through (or a beat from the 🎬 film pane). Tests (node, all
pass): officeFaults (13), officeJump, officeLook, officeMovie, filmGolden, filmScript, carSeat, occupants,
helicopter, lines, ropes, windowEntry, wounds, laserMark, rigid, ragdollGolden.

- **Motorway**: a driver at the van's wheel, seen through its windscreen and side window (not hidden in the box).
- **Arrival**: once the van stops, Bravo get out one by one by its doors and walk on (no one appearing beside it).
  Since WP-GETIN the van's doors are drawn: the cab doors swing, the back seats' men slide the side door back.
- **Heli call / roof**: no gun through the helicopter's shut door; the gunner sits in until it opens. The fast ropes
  drop out of the door and reach the roof before the first man slides; the men ride down them.
- **Roof, over the edge**: a man at the glass hangs on a straight, taut rope from the roof's edge (no slack loop);
  once he swings in, his rope runs over the window's head, not through the wall.
- **Upstairs / lab**: a man down bleeds onto the floor under him (no drops starting in the air over him).
- **Car park**: the gunner's laser shows as a red dot on its target only; a beam only where the breach's dust is.
- **The breach**: the door blown in as small bits and dust, no 25 cm cubes flying or lying.
- **The stack at the door**: the men keep out of each other (two running past each other in a tight gap may still
  brush); a man crouched aiming with a wall just in front of him holds his rifle lowered, no barrel in the wall.
- **Lab**: the hip-thrown man goes over onto his back over the desk (not head over heels); the monitors guard sits
  on his chair behind his desk, not in it.
- **The dead**: every body lies still on its floor within a few seconds (no twitching, none sinking through the
  floor upstairs into the room below). Watch the three upstairs guards from the ground floor in the lab beat.

- **The driver's trail** (the user, 2026-12-24: "the human doesn't leave a trail in the snow any longer"; test:
  `snowPrintsScene`): `?scenario=winterMorning`, watch the driver walk from the house to the blue car and round it as he
  clears its glass: his boot prints a stride apart, left and right, in the yard's snow, a few cm deep, and kept; walking
  in the yard yourself (`&walk=1`) the same; on the car's tracks (packed snow) and on a path you trod twice a boot still
  leaves a shallow print (a few mm); the car driven off packs the snow under its wheels only.

## The small follow-ups: ape coats, splats at animals, the banner, cranes, munitions, factions (WP-FOLLOW, FEAT-243)

- Tests: `coatTrace`, `creatureSplat`, `bannerCloth`, `craneRig`, `munitionsMoved`, `factions`, `rigTuningMoved`.
- Ape coats: a gorilla and a macaque close up in the rain and wading through mud: their coats darken and muddy where
  they touched (legs, hands), not all over in one tint; walk away and back: the fur still draws (no grey or black
  coat, no seams at the LOD switch).
- Splat at an animal: Rig › pick a dog (or another animal stand-in) › Splat: click on its back, then its flank: the
  splat lands where clicked and drips; ↺ clears it. The assistant: `splat { animal: "dog" }` does the same.
- The banner: Rig › a man with the banner spear (polearms): in wind the cloth droops and streams downwind and
  flutters, pinned along the staff; walking, it follows the staff (no stretching off it); Tuning › banner › windK at 0
  hangs it still.
- Cranes and containers: 📦 Objects › the STS crane: Animations lists *At rest*, *anim-gantry*, *trolley-out*,
  *hoist-down*, *lock*, *unlock*; each plays (the portal runs on its rails, the trolley out along the boom, the spreader
  down). The containers (20 ft, 40 ft): Looks lists the 12 lines and the reefer, each its colour. Port City: the
  moving boxes are the container's shape (ribbed, not plain bricks) in their lines' colours; the spreaders under the
  cranes.
- Munitions: Rig › frigate › **Munitions**: ball18 and ball8 with their numbers; set ball18's v0 to 300 and fire a
  broadside: the shot falls short; ↺ File's values. The rocket truck (rocket), the naval launcher (missile) and the new
  *artillery* item (mortar, howitzer) show theirs; a change of the rocket's motor.burn is used by the next ripple.
  Rig › heli › Tuning: an *Arms kg* group (gun, perRound … pylons).
- Factions: two frigates of Spain and France meet and fight as before. A story edge with the action
  `{ "relation": { "a": "spain", "b": "france", "is": "allied" } }`: after it is taken they sight each other as
  friends ("a friend sighted … no action"). Two squads, red and green, with `{ "relation": { "a": "red", "b": "green",
  "is": "neutral" } }`: they stop shooting at each other, both still at you.

## Into a car by its door (WP-GETIN, FEAT-260)

Tests (node, all pass): carDoors (5), occupants, carSeat, carShape, filmScript, filmGolden (office), officeFaults.

- `?scenario=winterMorning`: the driver walks to the blue car's driver door, reaches out with his right hand to its
  handle and the door swings open on its front hinge (the skin and the side window with it, the frost on the window
  too; the hole shows the seat inside); he turns, ducks and sits down in the seat, his left hand pulls the door shut
  by its inside handle; his hands on the wheel, the engine starts; he opens the door from inside, gets out, turns
  and pushes it shut, then clears the glass; at the end in again the same way and drives off.
- Look closely at the door's edges as it swings: no stretched paint between the door and the body; the B-pillar
  stays; the front wheel arch stays on the body; the door's shadow moves with it. The mirror and the handle trim stay
  on the body (known).
- `?scenario=officeMovie`, the arrival: the van's cab door swings open as the front men get out; the men from the
  back slide the side door back.
- On foot (`&walk=1`) at a parked car, E: you get in from your eyes with its door swinging open and shut.

## Every object's picture in the Open dialog (WP-THUMB, FEAT-270)

Tests (node, all pass): objectThumbs (9), projectLibrary, focusFrame, editorStages; libraryThumbs skipped until the bake.

- **The bake first** (one headless browser at a time): `node scripts/objectThumbs.mjs` (about 916 objects; `--list`
  shows which). Then `node --test test/libraryThumbs.test.js` (now strict: every object has its picture) and commit
  the `thumb.webp` files, the entries and `public/library/objects/index.json`. The objects it lists as failed: open
  each in 📦 Objects to see why.
- Open some of the pictures (`public/library/objects/props/city/alarm-bell/thumb.webp`, a ship, a tall mast, a flat
  yard, a creature): the whole object in the picture, from the front-right and above, the studio's light; none black,
  none empty.
- `?mode=edit`, 📦 Objects › File › Open…: every card shows its object's own picture; scroll quickly through a long
  folder: the dialog never stalls.
- Before the bake (or for an object without a picture file): its tile shows the drawn stand-in, then its picture a
  moment after it comes into view; close and open again: shown at once.
- 📦 Objects: change an object and Save to the project: its `thumb.webp` is written again, the whole object in it.

## A figure in one piece, the same at every rung (WP-FIT, FEAT-257, FEAT-262)

- Tests: `figureOnePiece`, `figureRungs`, `clothRungs`, `rungSteady`, `clothFigure`.
- 👥 Groups › the fire team, the sniper team, the pike square, the cohort: walk the camera round each man close up: no
  toe or heel through his boots, no knee through his trousers, the skin not showing in a seam at the waist or the neck.
  The rifleman wears clothes (cargo trousers, a smock, boots), not the old painted soldier. Expect still: a forearm
  showing through a sleeve where it bends (left in FEAT-257), the helmet's rim and the carrier's plates a little in.
- `?scenario=arena`: walk one fighter from far to near and back: his shape, proportions and clothes do not change at
  the switches (the knight's tabard, the samurai's hakama stay as they are); a cape in the wind does not snap when he
  goes out of the near rung (it settles over half a second). Kill one, walk away, come back close: his cloth lies on
  him, not floating above him, and settles on the ground round him.
- `?scenario=armoury`: watch the first minute from the default camera and then held still at a few distances: no
  figure flickers between looks; the soldier-archetype sitters (the miner, the reveller, the riot officer, the climber,
  the veteran) wear their own clothes and only the kit their file lists, no headset or boots of the soldier's.
  (Weapons through shields and the staff and gun grips are WP-ARMS'.)

## The Rig: reset after hits, its sections about rigging, looks where they are made (WP-RIGUI, FEAT-273)

Tests (node, all pass): rigResetAfterHits (2), rigLooksMoved (4), rigWorkbench, rigOverlay, sculptPanel, rigStandIn,
riggedObjects, rigWorkbenchItems, agentPresetsMoved, srcLayout, rigTuningMoved, assistantMcpLoad.

- `?mode=rig`, a soldier: Hit it › 💥 Hit the head, then the chest (or click him twice); he flinches or falls, his
  helmet off, blood puffs. Then **↺ Reset hits and splats**: he stands where he stood, whole (hp 100), helmet on, no
  puffs, the zones' bars full. The same after a 💦 Throw of wine: clean and dry again with the same button (there is
  no second reset in the Splat row any more).
- The same with 🫠 Go limp after the hits: the reset gets him up. A shell on a car's or the tank's part (broken off,
  on fire): the reset puts it back and out. The dragon: hit it bleeding, reset: whole and its blood gone from the
  ground. A dog or a horse stand-in: hit it twice, reset: it holds the pose it had before the first hit.
- The workbench's tabs: grouped as The item · Skeleton & IK · Animations & events · Hits & forces · Physics · View ·
  Wears & looks. A soldier shows no Layout or Munitions; a dog the same; the dragon no Layout and no Agent sections;
  the tank all of the shared ones. A palm: no Skeleton, Hit zones or Hit it.
- Wears & looks › Looks (a soldier, then the crusader): no clothing colour, garment, hair, beard, skin or age fields.
  His kit's pieces each with **📦 Open in Objects** (it opens the 📦 Objects module on that object); **🎒 Choose in
  Gear & loadout** opens that section. A civilian (Tom, Jonas): "Clothing colour … (from his older looks, still
  drawn …)": he still wears it; **✕ Take off**: the uniform's camouflage again. The knight's chains the same.
- **😀 Face…** opens the sculpt mode on the Face tab: Skin and age at the top; change his skin to dark and his age to
  0.8: shown on him at once, and kept when the Rig is opened again. **✂ Groom…**: Hair colour beside the hairstyle and
  beard; a new colour shown on his hair and kept.

## The climbing gym: within the joints' limits, out of the wall, on the floor (WP-CLIMB, FEAT-267)

Tests (node, all pass): climbGymBodies (every route climbed; the gym busy 150 s), climbGym, climb, climbTech, climber,
overhang, climbAI, rockClimb, frigateClimb, rigTuningMoved, srcLayout.

- `?scenario=climbGym`: watch the climbers on the slab, the vertical and the overhangs up close: no knee bent
  backwards or sideways, no foot turned past its ankle, elbows and wrists as a person's; the knees turned out a
  little on the steep walls rather than through the wall; the hips a body's depth off the face.
- Watch a climber drop off or fall from the slab and the boulders: he lands on the mat in front of the wall, not
  inside its foot; nobody stands in a wall afterwards.
- Feet on the floor: the mats, the rope walls' rubber, the café's oak and the street's pavement outside (12 cm
  high): no one walking with his feet under them. On foot (`&walk=1`) you walk on the mats and the pavement too.
- Known: now and then a hip turned past its range while a foot moves; the ragdoll lies ~5 cm into a mat.

## The species' coats in the creatures' entries (WP-GROOMS, FEAT-275)

Tests (node, all pass): groomPresets (every one of the old file's 41 presets found by species and coat, the same
groom; Save as species preset into the entry), editorLooks (the coats as looks, placed in one), rigWorkbench, srcLayout,
libraryThumbs, rigTuningMoved, assistantMcpLoad. Run with `npm run dev` (the object save needs the dev server).

- 📦 Objects › Creatures › Tiger: a **Coat** row under the name with Tiger and Leopard. Pick Leopard: the stage's tiger
  tinted the leopard's gold (eyes untinted); back to Tiger: as it was. Open the Cat: its Variant row (cat, tiger,
  leopard, lion) and its Coat row (tabby, black, ginger, white) both there. The Grass snake, the Horse (four coats), a
  bird (Songbird: robin, great tit, chaffinch) the same.
- Place the tiger in Leopard: in Edit world an Animal, species leopard, coat leopard, its body the tiger's object; it
  walks and stalks as a leopard. Place the cat in Ginger: a ginger cat.
- `?mode=rig`, an animal agent (a cat): ✂ Groom… › **Use the preset** (the ginger coat's colours in the regions),
  brush a stripe, **Save as species preset**: "Kept … Saved into creatures/animals/cat." and
  public/library/objects/creatures/animals/cat/entry.json's `coats.ginger.groom` changed on disk (git diff); its
  index item keeps its files and its picture. Reload: the preset is the saved one. **Forget**: the coat of code again
  in the world (the entry keeps the saved coat).
- The Rig workbench › Physics › Animal species groom preset: pick leopard, **Apply coat preset**: the leopard's
  regions (it reads them from the tiger's entry).
- No request for library/grooms/ in the network tab; the creatures' entries read once.

## Weapons held clear of shields and by their grips (WP-ARMS, FEAT-271)

- Tests: `heldClear`, `heldGrips`.
- `?scenario=armoury`: walk close round each man with a shield (the crusader, the viking, the crossbowman, the riot
  officer, the standard bearer): in his rest, guard and as he swings, no blade, axe, spear or gun shows through the
  shield's face or out of its back; the weapon hand sits off to his right of the shield. A dagger or second axe with a
  shield hangs on his belt. No blade through his own legs or head.
- The wizard with his staff: standing, the staff upright at his side in both hands; walking, it pitched forward under
  his forearm; the spear, pike, halberd and goedendag men the same (standing upright, marching pitched, fighting both
  hands spread along the shaft). The shaft lies across the fist, not along the forearm; no wrist bent or twisted as
  no wrist can.
- The riflemen aiming: the stock at the shoulder, the left hand under the fore-end with its elbow out a little, the
  wrist straight-ish (not bent back). The pistol cupped in both hands aimed, one hand on the move.
- Expect still: the veteran holds his crutch and his pistol in the same hand; a blow that meets the shield is turned
  aside, not stopped; the fingers do not wrap to each grip's size.

## The small boats' hulls in the library (WP-HULLS, FEAT-276)

Tests (node, all pass): boatHulls (5), boatKinds, inspectVehicles, rigCore, shipLooks, libraryThumbs, srcLayout,
rigTuningMoved. First rebake their pictures (`node scripts/objectThumbs.mjs --only ships/boats/rowboat,ships/boats/motorboat,ships/boats/sailing-dinghy,ships/boats/canoe`).

- 📦 Objects, open the Rowing boat, the Motor boat, the Sailing dinghy and the Canoe: each a whole smooth hull (red
  wooden rowing boat, grey aluminium motor boat, white dinghy, green canoe), its stripe and strake along the sides,
  floorboards and thwarts inside, no saw-toothed slivers; seen from below and from the stern closed (the transom; the
  canoe pointed both ends). The motor boat's outboard on the transom and a small cabin with its windscreen forward;
  the dinghy's mast, boom and sail, its tiller; the rowing boat's oars along the thwarts; the canoe's paddle across.
- Zoom out on each: the far levels still a whole hull (no holes, no slivers).
- The Rig › Vehicles › Row boat (and Boat): the boat drawn whole. In the island or the harbour scene, a rowing boat,
  a motor boat, a dinghy and a canoe on the water: no pale sheet across the boat at the gunwale (the stripe and the
  strake now a band down each side), the inside of the hull visible from above.
- Their pivots in the Objects editor's rig: the oars, the outboard, the sail (with the boom) and the tiller, the
  paddle each turns its piece about the right place.

## The kits are agents; every outfit a file of garments (WP-KITS, FEAT-274)

Tests (node, all pass): kitAgents (the armoury's sitters dress as their agents, an old file's kit loads as its agent,
the groups' people as their agents, the creatures' outfits, the baked figures as agents), outfitFiles (every coded
outfit a file, the same garments and colours as the code), agentKit, archetypes, sculptedArchetypes, clothFigure,
ninja, projects, heldGrips, heldClear, figureOnePiece, srcLayout, rigTuningMoved, assistantMcpLoad, scenes.

- `?scenario=armoury`: twelve sitters, each his agent's own clothes (draped cloth, not the soldier's olive painted
  under them), his gear and head; no headset, scarf or sunglasses on the wizard, the shaman, the miner, the climber, the
  reveller. The crusaders' and Vikings' squads fight as before.
- The editor › Agents (Open): the crusader, viking, two-sword samurai, halberdier, Flemish militiaman, crossbowman,
  riot officer, miner, wizard, veteran, carnival reveller, shaman, raider, standard-bearer, climber, ninja, and the
  guard, pirate and jet pilot, each with its picture; no Kits anywhere in Open or New. An old scene with a portrait's
  `"kit": "viking"` opens with the Viking sitting.
- The outfits now draped cloth (no painted tabard, hat or breastplate drawn in code): `?scenario=feast` (the king's
  gilt breastplate and belt, the jester's motley), `?scenario=arena` (the knight's tabard with its cross over plate
  and his great helm; the kung fu man, the samurai's lamellar), `?scenario=spellHall` (the magician's robe and staff),
  `?scenario=martialYard`, `?scenario=portCity` (the police and riot police), `?scenario=battleFormations` (the
  legionaries' scutum, the phalangites' aspis and sarissa), `?scenario=frigate` (the seamen, the pirates in the
  kraken beat), `?scenario=intro` (the gentleman). Look for: the garments on the body (not through it), the colours as
  before, nothing missing that the old drawing had but the pieces still to make (a crown, a kabuto, a galea, a
  headband, the jester's bells, a quiver); far off the figures in their outfit's colours; the frame time in a crowd.
- 📦 Objects › Kit: outfits: the twenty outfits (no pictures yet); Creatures › Human: its outfits list.
- `?scenario=winterMorning` (FEAT-300): the driver walking to his car and in it, zoomed from far to close: his own hair
  (and his coat and scarf) at every distance, no helmet far off. Far off he is the crowd's figure: its hair is now drawn
  close on the skull (the dome wider than the head, its rim at the ears, read as a helmet); a soldier's helmet, a cap,
  the police's and a knight's helm keep the dome. If a helmet still shows far off, note the distance.

## The scenes from the user's checks (WP-SCENEFIX, FEAT-277 … FEAT-299)

- `?scenario=reef` (FEAT-280): no "Trying to use 17 texture units" in the console; if a material still would, one
  warning "over the GPU's texture units" names it (the light rig's shadowed point and spot lights are now cut to what
  fits: render/textureUnits.js, src/files/rules/textureUnits.json).
- `?scenario=reef` (FEAT-281): the open water's three schools of fish over the reef, roaming it (not in a corner);
  swim at them (C to dive): they scatter.
- `?scenario=reef` (FEAT-282): zoom or orbit the camera down: it goes under the surface; up: it comes out; standing
  still at the surface it stays on its side (no lifting back over the wave). Feel: too easy, too hard?
- `?scenario=portCity&place=park` (FEAT-292): the camera starts over the park; benches under the sitters; people walk,
  cars drive (the clock runs); zoom in and out: do the sitters pop between their far and near figures?
- `?scenario=fantasy` (FEAT-277): the boats at the landing stage moored fore and aft, lying along it, riding the small
  waves (no listing, not lifted out of the water).
- `?scenario=fantasy` (FEAT-278): the cavalry and the mounts with their riders drawn as far as the riders are (no rider
  floating on a hidden horse); their hoof prints in pairs across their way, each foot its own print.
- `?scenario=pasture`, the Edit world tab (FEAT-297): the riders seated on their horses (and in the elephant's howdah),
  not standing inside them, before the world is stepped.
- `?scenario=waterWorks` (FEAT-298): the wheels' piers, flume and trestles drawn as smooth boards and beams (no voxel
  cubes); open the sluice: the gate swings open and settles (no flapping open and shut); the water over the ground moves
  smoothly (no metre jumps), and the frame rate while it runs (the FPS counter: note it).
- `?scenario=winterMorning` (FEAT-299): the driver walks to the car and gets in without spinning round at the door; he
  turns towards the door as he walks; getting out he turns back to the door and closes it.


## The region usable from afar, the mouse camera in worlds of places, and the time pane (WP-REGION2, FEAT-318, FEAT-301)

Tests (node, all pass): farView (6), timePane (3), region, places, scenery3, seamlessAhead, transportService(s),
transportRouting, airports, cityLife, portCityLife, srcLayout, rigTuningMoved, assistantMcpLoad, settings, help; scenes
check. Pages: [region.md](../engine/world/region.md#seen-from-afar-the-camera-the-load-and-the-frame-feat-318-wp-region2),
[transport.md](../engine/world/transport.md#the-time-pane-feat-301).

- `http://localhost:5174/?scenario=region`: left-drag orbits round the airport, right-drag pans, the wheel zooms, as in
  `?scenario=reef`. It should no longer feel as if the view turns about the camera itself. Pan over to Port City: it
  takes over (its people and cars) once the camera is within ~250 m of it; from high up the place you started in keeps
  running.
- `http://localhost:5174/?scenario=fantasy`: the same mouse camera as in other scenes from the start (it was taken over
  by the great forest at once, the orbit point a metre ahead of the camera). Pan to the castle or the temple: they take
  over as you look at them, and the orbit carries on smoothly.
- The region's load: note how long until the loading screen goes (before: all 13 places built at the start; now the
  airport and the three near it). `fire.loadTimes` in the console. From the start view the far cities are boxes (their
  buildings as blocks, walls and roofs) on plates; flying or panning near one, its real buildings come in.
- F3 (the profiler) at the start view: the draws and triangles (the budget 600 draws, 3 M triangles); tell me the FPS.
  Trains far off are plain coloured bodies, near ones the railway's cars; departure boards only near the stations.
- The time pane (FEAT-301): the ⏱ button at the bottom middle of the view (it shows the clock), or K in Play and Edit
  world (not while walking), or the Play panel's *⏱ Time pane*. ⏸ / 1× / 10× / 60× / 600×: the clock's speed; the sun,
  the buses and the planes follow it. *Jump to* 08:00 › Go. The list of coming departures: click a flight (✈): the
  clock goes to a minute before it and the camera follows the plane from its gate, its push back, taxi and take-off;
  orbit round it as it goes; *Stop following*. *⏭ Next departure* does it for the first in the list.
- `http://localhost:5174/?project=airfield`: the same pane there (the user's check 13): its flights listed, a click
  follows one.
- Tell me: is the mouse right in both scenes, how long the region takes to open and its FPS from afar, whether the far
  cities' blocks look acceptable, and whether the pane's speeds stay smooth at 600× (the city's people and cars
  stepping in 5 s steps there).

## The Rig from the user's check: hit areas, files, footprints, test physics, objects with it (WP-RIG2, FEAT-317, 314, 315, 316)

Tests (node, all pass): rigHitAreas (4), rigFileMenu (4), rigTestPhysics (4), rigBenchProps (5), rigOverlays,
rigWorkbench, rigLooksMoved, rigResetAfterHits, rigOverlay, rigWorkbenchItems, rigForces, rigFiles, rigTuning,
creatureZones, rigLayout, srcLayout, rigTuningMoved, assistantMcpLoad.

1. **Hit areas (FEAT-317)**: `?mode=rig`, the soldier. The top bar's **View › Show › Hit areas**: his zones drawn over
   him (red head, yellow torso and pelvis, blue arms, green legs, see-through). Switch **View › Overlays › Boxes** off
   and on: the hit areas stay. The workbench's **View › Zones (hit areas)** is the same switch (ticked with the menu).
   Then a dog (🦴 Rig ▾ › Open… › a dog): its balls on its head, neck, heart, belly, haunch, legs. The tank: its armour
   and tracks boxes. Off again: all gone.
2. **The rig file in the picker (FEAT-314)**: the dragon. **🦴 Rig ▾**: under File · Agents a **File · Rig file**
   section: 📂 Load dragon.rig.json, 💾 Save dragon.rig.json, Export dragon.rig.json…, Import rig file…. Export: a
   download. Import the downloaded file back: "Imported …". Then **↺ The built-in dragon.rig.json** appears; press it.
   The workbench's Animations no longer has the Load/Save buttons (it names the file and points to 🦴 Rig ▾ › File).
3. **New clip (FEAT-314)**: Animations › **＋ New clip**: the form (Blank / A copy of one of its clips / 🎥 Recorded from
   motion capture). Blank "Lift": in the list. On the soldier choose 🎥, a short video of a person, ⏺ Record: the clip
   made and listed. On the dragon the 🎥 option is greyed and the reason shown. No separate "Record from motion
   capture" row any more.
4. **Footprints (FEAT-314)**: Animations › **👣 Footprints** ticked (or View › Show › 👣 Footprints): a bed of soil
   under him; ▶ his walk: prints. The dragon in flight, a boat: "not here (…)".
5. **Test physics (FEAT-315)**: the tabs read … Animations & events · **Hit zones & munitions** · **Test physics** ·
   **Environment** · View …. Open Test physics on the soldier: the tools 💥 Hit · ➡ Push · 💦 Splat · 🫠 Go limp ·
   🧲 Force clip. Move the mouse over him: the zone under the cursor lights up (a see-through box). Click his head:
   hit there. Press on his chest and drag to the right: a yellow arrow grows into the chest; let go: hit, he is pushed
   to the right, harder the longer the drag. The camera does not turn while aiming; a drag beside him still turns it.
   ➡ Push: a drag shoves him that way. 💦 Splat: the fluid picker shows; a click throws at the point clicked, a drag
   from the side it comes from (more the longer). 🫠 Go limp: a click drops him. **▸ Advanced**: each zone's 💥, the
   splat's numbers, Push +x / down, Tow, the force clips, the ragdoll. **↺ Reset hits and splats** still resets all.
   **Environment**: only where it is (gravity, buoyancy, wind, drag, weather, a steady force), no push or ragdoll.
6. **Objects with it (FEAT-316)**: the soldier, Animations: ＋ New clip "Lift" (blank, 3 s). Under **Objects with it**
   pick *Wooden crate*, **＋ Add object**: a crate in front of him. With the transport at 0 s: ◆ Key. Scrub to 1 s:
   ✊ Grab (hands): his hands go to the crate's sides. Scrub to 2.5 s: ✋ Release. ▶ the clip (a pick-up of his own
   keyed in ✏️ Edit, or any clip that lifts his hands): between 1 and 2.5 s the crate rides with his hands, after it
   stays where he let go. 🦴 Rig ▾ › 💾 Save human.rig.json, reload the page: the crate and its keys are back.

## The head joined on every figure (WP-NECK, FEAT-307)

- `?scenario=climbGym`: walk up close to the climbers and the people at the bar and the desk (they wear clothes: the
  bare body under them has a neck of its own). From behind and from the side, where the head meets the shoulders: one
  neck, no second neck's skin showing through it behind or at the sides, no step or ring at the collar line. Watch one
  turn his head or look up at the wall: the join stays closed (no skin poking through, no gap opening).
- `?scenario=armoury`: the heavy men (the knights, the vikings: a thick neck, their muscle baked on): the same from
  behind and in profile.
- `faces.html` with n > 1 (a woman's body, an older man's head): the join at the back of the neck, and as the head
  turns. Note any figure where it still looks stitched: who, and from which side.

## The rungs, the armoury, the pet yard, the SUV and the pictures (WP-RUNGS, FEAT-300, FEAT-303 … FEAT-305, FEAT-313)

- `?scenario=armoury` (FEAT-313): each man appears whole (his stand-in until his garments, kit, worn objects and hair
  are in, then himself at once): no flicker of cloth and gear coming one by one. The miner holds his pickaxe by its
  haft, head up, both hands; the shaman holds his torch upright by its grip (not as a fire arrow). The crusaders in the
  back no bulkier than the one in front (no blue tabard under the plate). Note any man still drawn piece by piece.
- `?scenario=winterMorning` and `?scenario=climbGym` (FEAT-300): zoom out and in over the people: the far ones in
  their garments' colours (shirt and trousers apart), no helmet far off on a man without one close up; the driver a
  civilian (no helmet, armour or pack). Note the distance of any change of look.
- `?scenario=petYard` (FEAT-305): the dogs at a dog's pace (walking, trotting; galloping only when sent); walk them
  through the muddy patch and the puddle between their homes (x -4, z -9 and x 1, z -11): mud on their legs and bellies, wet from the puddle,
  drying after. Note a dog's speed if it still looks too fast (the FPS too).
- `?scenario=rainyYard` (FEAT-304): the parked SUV drawn as the library's luxury SUV (its smooth body, glass with the
  beads running) from the start, not a car of boxes; drive it off and park: still it. Any other scene with a car of
  boxes: name it.
- File › Open, 📦 Objects (FEAT-303, after the bake: `node scripts/objectThumbs.mjs --only <the ids in the report>`):
  each apartment, office, shop and house of `buildings/city` its own whole building (not the same slab); the water
  props pictured. The anatomy's heads, teeth and tongues still drawn live (not baked yet).

## The gravity lab without voxels where things move (WP-GRAV, FEAT-261)

Tests (node, all pass): gravityModelled (3, new), gravityZones, creatureZones, itemZones, timeZones, zoneMagic,
waterStructures, shores, water, oneWater, waterLook, windows, rigid, impact, glassDrops, pathReaches, srcLayout,
rigTuningMoved, assistantMcpLoad; scenes check. Page:
[gravity-and-time-zones.md](../engine/physics/gravity-and-time-zones.md#gravity-gravityatw-p).

- `http://localhost:5174/?scenario=gravityLab`: the crates in each bay are the library's loose crate (planked boxes, not
  voxel blocks), two on the floor and one on top. Weightless bay (left): within a second they lift off and drift up
  slowly, turning. Moon bay (middle): they stay, settled. Sideways bay (right): they slide right and land against the
  new concrete wall at the bay's right side (one may splinter if it hits hard).
- The three fountains: a smooth round stone basin and a bronze nozzle (no stair-stepped ring of voxels); the water in
  each one round sheet with a smooth edge. Left and middle: level. Right: after a second the water's surface leans,
  high on its right side up to the rim, low on its left, easing into it rather than jumping.
- Throw a grenade (3) at the crates in the weightless bay: they fly off as crates and splinters, and what the blast
  throws out flies as lumps of their material that keep drifting, not as cubes that stick to what they touch.
- Still voxels there, as before: the maples' trunks and branches, the braziers, the floor and the wall. Say if any of
  those should be next.
- `http://localhost:5174/?scenario=timeLab`: its fountain is drawn the same way (stone basin from the file, its water
  one sheet), level.

## Ivy and boulders as object coatings; ✂ Cut away explained; a pin for the walk-in start (WP-OBRUSH, FEAT-309, FEAT-308)

Tests (node, all pass): coatings (5, new), surfacePaint, ivyBrush, materialLayers, objects, objectsPanel,
objectsEditMore, objectsTools, climbAI, climbRock, climb, climbGym, terrainMode, walkStart, help, srcLayout,
rigTuningMoved, assistantMcpLoad; scenes check. Pages: [objects-editor.md](../engine/editor/objects-editor.md#coatings),
[terrain-tools.md](../engine/editor/terrain-tools.md).

1. **Ivy on an object** (`http://localhost:5174/?mode=objects&object=buildings/parts/wall-segment`): Materials ›
   **Coatings**: 🌿 Ivy, drag over the wall's face from its foot to its top, a metre or more across (a climbable patch needs
   0.8 m × 1.2 m; this wall is 1.25 m high, so paint all of its height). The face turns
   moss green where you painted (a layer *🌿 Ivy* appears in the layers below); the line under the buttons says
   *1 climbable wall patch (w × h m)*. ⌫ Erase takes it off where you paint; Ctrl+Z undoes a stroke.
2. **Boulders on an object**: same object, 🪨 Boulders, a few dabs along the wall's foot and one on its top: a grey
   Rock layer there; the line says *about N boulders*.
3. **In the world**: + Place it in Edit world (or reload a scene that has it): ivy leaves grow up the painted part of
   the wall (no rock slab in front of it), boulders lie at its foot and on its top. Walk in (🚒) and climb the ivy
   (walk into it): holds are offered as on a climbing rock. Every copy of the object has both.
4. **The shortcuts**: in Edit world right-click a placed library object › *🌿 Grow ivy over it…*: the 📦 Objects
   module opens on it with the Ivy brush picked (Materials). On an object built in code (a house of `?scenario=village`)
   a note says so and ivy is grown over it in the scene as before.
5. **Not in Terrain any more**: `http://localhost:5174/?scenario=catacombs`, Edit world › ⛰ Terrain: no "On objects"
   group; Ivy and Boulders are not among the brushes. Ivy painted earlier in a saved scene still shows.
6. **✂ Cut away** (same page): at the very top of the Terrain panel, the button *✂ Cut away: on (section view)* and
   under it a line saying everything above N m is hidden to see and paint the floors under the roof, *(on by itself:
   this place is underground or indoors)*, and a *Hide above* slider. Click it: *✂ Cut away: off*, the rock over the
   galleries shows again; click again to cut.
7. **📍 Walk-in start** (beside it): the mouse pointer is a red map pin (its tip where you click), no brush circle; a
   green ring with a post shows on the floor under it. Click a gallery floor: the walk-in marker moves there. Pick
   another tool: the normal pointer is back.

## Port City's park at real time (WP-PARK, FEAT-319)

Tests (node, all pass): portCityLife (7), cityLife, timePane, farView, portCity, portCityPlaceFrames, thermocadence,
crowdDraw, sceneLook, srcLayout, rigTuningMoved, assistantMcpLoad; `node scripts/scenes.mjs check`.

1. **Real speed**: http://localhost:5174/?scenario=portCity&place=park. The ⏱ button at the foot shows the clock with no
   "60×" after it (real time). The cars on the streets round the park drive at a town's pace (no faster than ~50 km/h),
   the people walk. Watch a minute: nobody suddenly runs off at speed. Open the time pane (K): 60× runs everything 60
   times faster (cars and walkers too), 1× back to normal. Fewer people are out than before at 60×: at real time a
   300-resident city has a handful on its streets at once (the density is WP-ANS's).
2. **Facing the bench**: zoom down onto a bench with someone on it: he sits on the seat with the bench's back behind
   him, facing the path, not staring into the backrest. Every bench in the park faces its path.
3. **Getting up**: at 1× nobody moves off a bench for up to an hour (their hour in the park). Press 600× for ~15 s
   (two to three hours): all the sitters get up and walk off; nobody stays sitting on a bench into the afternoon. Back
   to 1×.
4. **The console**: F12 › Console on load: no 404 for `/ph/index.json` (the repo serves an empty index there now).
   Other 404s (a scene's `.bake`) are FEAT-296's.
5. **The frame (F3)**: over the park at medium: note the fps, ms, draws and triangles. Expected within 600 draws and
   3 M triangles; the simulation's share lower than before (the city's heat now steps at 10 Hz: quiet). Please send
   the F3 numbers (they go into docs/engine/rendering/costs-and-limits.md).

## Traces, next: tyres on the contact image, a cart, a ball and a crate in the world, the assistant's ground tool (WP-TRACE2, FEAT-258)

Tests (node, all pass): groundProps (10), assistantGround (3), groundTraces, groundView, groundMarksOne, groundContact,
groundDust, groundCover, groundRamp, contact, fantasyTraces, snowPrintsScene, surfaceTrace, surfaceTraceFx, traceMap,
coatTrace (103 together); assistantMcpLoad, assistant, assistantScripts, srcLayout, rigTuningMoved, rigWorkbenchItems,
scenes (49); animals, animalLife, animalsHerds, riders, simCore, walkStart, propsMerge (75: the deer's roar once
failed under load, passed alone); `node scripts/scenes.mjs check`: no drift.

1. **The yard** `http://localhost:5174/?scenario=tracesYard`: a mud yard. A horse walks a round of 16 m pulling the
   cart (the village cart), its wheels turning; behind it two ruts with low berms either side and the hooves' prints
   between. Walk up to the ball (in front of you): walking into it you dribble it; **E** kicks it, **Shift+E** a hard
   lofted kick; its trail in the mud. Walk into the crate to the right: you push it, its drag band behind it; **E**
   takes hold and you drag it (back away), **E** again lets go. The bigger crate (400 kg) beyond: "too heavy". Your
   boots are deeper while you push or drag.
2. **Tyres on the contact image**: `http://localhost:5174/?scenario=winterMorning`: when the driver has cleared his car and drives off through the snow:
   two ruts packed (not a strip pasted on), the tread's pattern in them, the snow thrown to the sides; braking hard,
   the ruts deeper and dug. `http://localhost:5174/?scenario=motocross` (or the SUV track): the ruts in the dirt and mud
   with berms; on the wet road a dark line; on dry asphalt nothing.
3. **Tracks**: `http://localhost:5174/?scenario=tankDuel`: the tanks' two track bands with their berms, deeper on soft
   ground, the grass crushed.
4. **The rig file**: `http://localhost:5174/?mode=rig`: 🦴 Rig ▾ under Machines & props: **groundCart**, **football**,
   **groundCrate** (ground-props.rig.json): their tuning (cargo, kick, dribble, the crate's grip and strength) in the
   workbench.
5. **The assistant's ground tool**: on `?mode=rig` with the horse, ask the assistant "set the snow under the horse
   40 cm deep": View › Ground turns on, the soil Snow, 40 cm; "the soil under it: mud": mud at its own depth. With a
   boat: it answers that a thing of the water leaves no traces.

## Big bodies moving the sea, the kraken's wreck, no sea in a dipping hull (WP-SPLASH, FEAT-265, FEAT-312, FEAT-320)

Tests (node, all pass): seaDisplace (5), shipWreck (3), hullMask (4), waterWake, kraken, krakenPrey, krakenForces (the
golden runs unchanged), frigateSeaDamage, frigateTactics, the water, boat, hull and frigate tests, srcLayout,
rigTuningMoved, assistantMcpLoad; `node scripts/scenes.mjs check`. Links on `http://localhost:5174/`.

1. **The kraken coming up** (`?scenario=kraken`, FEAT-265): before it breaks the surface the sea heaves up over it in a
   dome and boils white; as it breaks through, the sea bulges and rings run out from it, columns of spray round it; as
   its head and mantle rise, sheets of water pour off its sides and it keeps dripping for a few seconds after (white
   where it falls). Its arms: spray off them as they come out, a wall of spray and rings where one slaps down, the sea
   heaving round them.
2. **Going down** (the same, when it drags her under): a hole in the sea over it that fills from the sides and rings
   out; over where she went, air bubbling up for half a minute, white water going round on a slow swirl; anything
   floating there drawn round.
3. **The wreck** (FEAT-312): before she goes under, her launch is lifted off her booms, swung out over her side and
   lowered to the sea (no boat appearing out of nothing); in the water it rolls and pitches on the waves, its men sitting
   in it moving with it. Her men jump from her deck into the sea (a small splash each). The dead float face down,
   rising and falling with the waves, never under them. If she sinks before the launch is out, it floats off her deck
   where it lay. (Also the intro's kraken: `?scenario=intro&beat=kraken`.)
4. **Fantasy's boats** (`?scenario=fantasy`, FEAT-320): the moored boats by the stage; watch one as it dips on the
   waves: no sea surface inside its hull, from above and from the side, at the bow, amidships and by the transom. The
   sea outside it right up to its planking (no gap of missing water round it). Same for a rowing boat in the island or
   harbour scene.
5. **Cost**: with the kraken near the camera, the water's cost (`fire.view.waterFx.stats`; the frame time): the near
   field is coarser then (1 m cells over 160 m), it should cost no more than a man wading.

## The water wheels drawn as their models (WP-WHEEL, FEAT-324)

Tests (node, all pass): waterWheelDrawn (new), waterWorksFix, waterStructures, waterForce, pathReaches, waterfall,
gravityModelled, buildingFiles, bakedObjects, srcLayout, rigTuningMoved, assistantMcpLoad; scenes check. Page:
[land-water.md](../engine/weather/land-water.md#the-water-wheels-drawn).

- `http://localhost:5174/?scenario=waterWorks`: zoom to each wheel (the undershot in the head race, the overshot under
  its flume). Each a timber wheel: two round felloes with an iron band inside each, eight arms a side from the hub, the
  paddles across (the overshot's closed into buckets by side boards and a floor, water in the loaded ones), the axle
  through the hub to the piers; no cubes anywhere on or round the wheel. Each turns with the water (the undershot slow,
  the overshot faster as its buckets fill). Zoom out until the wheel is small: still a round wheel with its arms (fewer
  segments), then gone far off. If cubes still show at a wheel, say which: the stone or the timber lining of the race
  under it (the terrain's water path, not the wheel), or on the wheel itself.
- `?scenario=intro` (the island's mill house on its river): its undershot wheel drawn the same way, turning.


## Riders astride and close up; no fur on the elephant (WP-RIDE, FEAT-321, FEAT-322)

Tests (node, all pass): rideAstride (5, new), riders, pastureRiders, fantasyTraces, neckSeam, animals, animalLife,
animalsHerds, beastFigures, beastRigFrame, groom, groomPresets, groomFigure, crowdDraw, creatureLooks, culling,
railRiders, srcLayout, rigTuningMoved, assistantMcpLoad; scenes check. Page:
[land-animals.md](../engine/creatures/land-animals.md#riders-astride).

1. **Knights astride** (`http://localhost:5174/?scenario=fantasy`, the village's cavalry): walk up to a knight on his
   horse and round it. His thighs apart over the saddle, his knees out round the horse's barrel and his feet down
   either side in the stirrups by its girth; nothing of his legs inside the horse (look from the front and from
   below). The same with a couched lance and the sword cut when they charge.
2. **Close up**: 3–5 m from a knight (the others of the cavalry farther off): his own figure, his clothes and his face
   as a villager's at that distance, not the plain low-poly stand-in. From 15–20 m his low figure (still his).
3. **Far off and while they load**: from 30–60 m, and in the first seconds after the page opens, the stand-ins on the
   horses also sit astride, their legs either side, not seated with their legs through the horse.
4. **Edit world** (same page, the Edit world tab, before Play): the knights already astride as in 1.
5. **The elephant up close** (same page): go close to a war elephant (2–5 m) and away again: its hide stays bare grey
   skin, wrinkled, at every distance; no fuzz of fur appears as you come near. A horse still has its short sleek coat
   close up. The king and his archers stand in the howdah, over its back.
6. **The seat is data**: in public/examples/rigs/horse.rig.json (tuning, the *seat.* rows) set seat.stirrup's first
   number (across) from 0.4 to 0.5 and reload 1.: the knights' feet stand further out from the horse. Put it back.

## Ivy and boulders brushed on part of an object, not the whole object (WP-COAT2, FEAT-326)

Tests (node, all pass): coatings (8: 3 new), surfacePaint, ivyBrush, materialLayers, objectsPanel, coatLook, climbAI,
climbRock, terrainMode, srcLayout, rigTuningMoved, assistantMcpLoad; scenes check. Page:
[objects-editor.md](../engine/editor/objects-editor.md#coatings).

1. **In 📦 Objects** (`http://localhost:5174/?mode=objects&object=buildings/parts/wall-segment`): Materials ›
   Coatings › 🌿 Ivy. A ring the size of **Brush size** follows the cursor; drag one short stroke on the left part of
   the wall's face. Only that stroke turns moss green (not the back of the wall, not the rest of the face). Paint a
   second stroke on the right part, apart from the first, top to bottom: the line under the buttons counts the
   climbable patches by the painted areas (two strokes apart: two, or none for a stroke smaller than 0.8 × 1.2 m),
   never one patch over the gap. The brush size slider goes no larger than a quarter of the object.
2. **Edit world, a code-built house** (`http://localhost:5174/?scenario=armourRange`, Edit world): right-click the house (or a
   wall) in the outliner › **🌿 Ivy brush on it…**. A bar appears over the view (Coating …: 🌿 Ivy, 🪨 Boulders, ⌫ Erase, Brush
   size, ✓ Done) and a green ring on the house under the cursor. Drag over one patch of one wall: green marks follow
   the stroke; on release the scene builds again and ivy leaves are on that patch only, not round the whole house.
   Drag on the ground (off the house): the view turns as usual. Pick 🪨 Boulders and dab the foot of the wall:
   boulders there only. ⌫ Erase over the ivy takes it away; Ctrl+Z undoes a stroke. Esc (or ✓ Done) stops the brush.
3. **Kept with the scene**: save the scene (Ctrl+S), reload the page: the ivy and boulders are where you brushed.
4. **A library object** (place the wall segment of 1. in Edit world): its menu has 🌿 Ivy brush on it… (this copy, as
   in 2.) and **📦 Coat it in Objects (every copy)…** (opens Objects with the Ivy brush, as before).

Answer: did any coating still cover the whole object (which step, which object)? Was the brush's ring the size of what
it painted? Did the Edit world brush ever pick the object or turn the view while you were brushing on it?
