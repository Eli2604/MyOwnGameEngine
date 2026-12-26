# Floating

What floats and how: rigid hulls by Archimedes over their real shape (boats, the carrier), the water
aboard, the people in a seaway, drifting and rowing, the kinds of boat and their sounds, the sea by its
floor; and the engine laws the frigate's cases run on (fire off the grid, a shot through voxels, flooding by
compartments, rope by its breaking load, hulls meeting hulls).

Main files: src/sim/buoyancy.js, sim/boats.js, sim/boatSeaway.js, sim/boatCrew.js, sim/movingBody.js,
sim/seaState.js, audio/boatSound.js, audio/boatVoices.js, render/floats.js, render/boatCrew.js;
physics/chunkFire.js, physics/hullContact.js, sim/lines.js, sim/worldSteps.js.

## Floating: Archimedes (boats, the carrier)

`sim/buoyancy.js` floats a rigid hull. The hull is a shape (keel line, sheer line, the half-breadth at every
height of every station: a box, a rowing boat with a transom and a fine stem, a big ship), sampled once into
~1800 cells (the carrier ~11 000), each holding the volume of the envelope there and how much of it is the
open inside of the boat. The planking's volume is its surface × thickness × density (× a factor for frames,
thwarts, gunwale): a 4.3 m clinker boat of larch weighs ~125 kg, an aluminium one ~95 kg, GRP ~135 kg.

### Each step

In its pose on the water as it is there (still, or the weather's waves: the same spectrum `render/ocean.js`
draws, `waveSpectrum`; in the app the very waves drawn):

- **buoyancy** ρ_w·g·V_submerged, each cell's share where the cell is (their sum acts at the centre of
  buoyancy); ρ_w 1025 kg/m³ on the sea, 1000 on a pond or lake;
- **weight** m·g of the hull, the load and the people at the centre of mass, and of the water aboard where
  it has sloshed to;
- heave, roll and pitch as a rigid body with the water's **added mass** (heave ≈ ½·ρ·π/8·B²·L, going with
  the square of the breadth still wetted as it lifts clear: thrown off a crest it flies and falls freely)
  and **damping** on its motion *through the water* (the water's own rise, fall and tilt under it taken
  off): wave-making (ζ 0.25 heave, 0.08 roll, 0.3 pitch), quadratic drag, and in roll the viscous drag of
  bilges, keel and side (`rollDrag`, Ikeda's terms);
- the wind heeling it (½·ρ_a·C_d·A·U², its arm as cos²φ), coming up over its first ~2 s afloat as the
  waves do. Placed on a sea, it is seated on the waves where it lies (their height, and for a boat their
  slope).

### Righting arm, water aboard, buoyancy tanks

**The righting arm** is the hull's real shape, not a metacentric guess: each cell's share under the water is
that of the band of its height the hull fills, so at the 7 layers a boat is sampled in its GM comes out as
at 40 (~0.75 m for a 6 m launch: KB + BM − KG), and at any heel the centre of buoyancy is the submerged
volume's.

**Water aboard** (holes, the gunwale, green water off the waves, rain) lies where it would at rest in the
pose, with the static **free-surface effect** (GM less ρ_w·i_fs/Δ, i_fs the surface's second moment about
its own centre line: test/boatStability.test.js checks it on a box), but gets there **sloshing**: its
centre a damped oscillator, ω² = (π g/b)·tanh(π h/b) across a surface b wide over water h deep (~4–6 s with
a few cm in a 2 m boat), ζ 0.35. Rolling faster than it sloshes, it lags and damps the roll as an anti-roll
tank does. Its weight bears as m·(g + a). Over the gunwale it runs both ways, from the higher level to the
lower (a drowned weir), so a swamped boat fills to the sea's level and no more, and one rolled onto its side
pours its water out.

**Buoyancy tanks** (`flotation`) are along a launch's sides under the benches and in its ends: swamped, it
floats level on them, awash; capsized, it comes back up.

A 6 m open launch (two aboard) lies out a 14 m/s sea beam on with 300 l in it, or with 0.9 m³ poured in over
90 s; flooded to ~15 cm under its gunwale it swamps and goes over; in a breaking 20 m/s gale beam on the
breakers roll it over, never in the first seconds (~10–65 s), and head to the sea it rides it out
(test/boatStability.test.js). The waves' blows and the green water are sim/hullSpray.js's:
[On what floats](../weather/waves-and-spray.md#on-what-floats-boats-a-man-in-the-surf-the-debris).

### Her people in a seaway (sim/boatSeaway.js)

`stepSeaway`, each step from sim/boats.js `stepDrift`: the seas' danger to her (`seaDanger`: their Hs against
her beam, from 0.8 to 1.6 B, more as more of them break).

- Past `SEAWAY.on` the one at the oars or tiller (an AI) keeps her bow within `SEAWAY.safe` (43°) of the seas
  (under power her stern too, running before it): on his way if it lies inside, else on the edge nearest.
- With nowhere to go he streams a sea anchor from the stem (`f.drogue`: a 0.45 m² canvas cone, its drag
  against her drift at the bow, sim/boats.js) and lies to it head to the seas (drifting ~0.85 m/s instead of
  ~2.8 beam on in 20 m/s); in again when the sea goes down.
- The others brace (their weight out to 0.4 m to her high side as she rolls: drawn as the `boatHike` lean,
  sim/boatCrew.js) and bail (4 l/s a man; alone, the rower ships his oars to bail past 30 % of what she
  holds).
- Past 1.3 rad of roll she is over (`f.seaway.capsized`, a `capsize` sound); back under 0.6 rad she is up.
- `f.seamanship = false` turns it off (lying ahull): in the 20 m/s gale beam on she goes over; with her crew
  at it, from the same seas, she rides them out (test/boatStability.test.js).

### API

| `makeBody` option | What it is |
|---|---|
| `hull` | the shape (`boxHull`, `rowBoatHull`, `shipHull`, or a spec through `hullFrom`), sampled by `sampleHull` (7 layers) |
| `material`, `loads` | the planking (`HULL_MATERIALS`) and the masses aboard `{ m, p }` |
| `flotation` | m³ of sealed buoyancy tanks (water cannot come in there) |
| `holes`, `windage` | holes in the planking; the area the wind heels |
| `rho` | the water's density (`RHO_SEA`, `RHO_FRESH`) |

`equilibrium(b)` → `{ Y, draft, roll, pitch, V, sinks }`; `stability(b)` → `{ GM, GZ, eq }`; `placeAt`,
`stepBody(b, dt, { level, t, waves })`; `waterAboard(b, pose)` (where the water lies, its free surface),
`rollDrag`, `SLOSH_ZETA`; in the world `stepFloats`, `initFloat`, `stampFloat`.

### Draft, holes, sinking

The **draft** emerges where buoyancy carries the weight: an empty wooden rowing boat sits ~9 cm deep, ~12 cm
with one aboard, ~15 cm with two, ~19 cm with four (2.5 % deeper in fresh water). Pushed down it bobs back
(heave period ~1.2 s). Heeled, the centre of buoyancy moves to the low side (GM = KB + BM − KG,
BM = I_waterplane/V; GM ~0.3–0.6 m): it rights itself in a few rolls. Water comes in through **holes**
below the waterline (Torricelli, Q = 0.62·A·√(2gΔh)) and **over the gunwale** where it dips under (a weir,
1.77·d^1.5 per metre): it settles, the freeboard shrinks, the inflow grows. Overloaded (2.5 t in a 4.3 m
boat) it swamps and sinks; holed, an aluminium boat goes down while a wooden one fills to the outside level
and floats waterlogged on its planking, as does an aluminium one with buoyancy tanks. In the world the
planking is voxels (hidden, drawn by `render/floats.js` in their pose): where fire or a blast takes it away
below the waterline, that is a hole.

## Drifting and rowing (sim/boats.js)

A boat also surges, sways and yaws: the water drags it towards the current where it is (a river's, a
whirlpool's, `w.sea.current`, and the wind's surface drift, ~3 % of the wind on the sea) with surge
resistance ½·ρ·0.012·S·u² on its wetted surface and side-on drag ½·ρ·1.0·L·T·u², its added mass, and the
wind on its topsides. Moored (params *moored*, *mooring*: a painter from its stem to a ring ahead) it swings
on its line; cast off it drifts, is kept off the shore, and finds the water's level and the bottom.

**Keys**: walk up to one and press E (Shift+E for a boat with a destination) to sit at the oars. W/S pull and
back water, A/D turn (one oar pulls, the other backs), C casts off or makes fast, E steps ashore. Each
stroke (2 s, drive 42 %) pushes at the rowlocks with up to 160 N an oar: ~1.4 m/s.

**AI**: soldiers take seats with `boardSeat` / `leaveSeat`; the one on the rowing thwart rows with `row` or
`rowToward` (or `f.row.goal`); see the top of `sim/boats.js`. The squads (`ai/vehicles.js`) board by their
own seats (their weight aboard), and the man in the drive seat rows, motors or sails them where they go.

A rifle round through its planking (the ray against the hull's shape in its pose) or a blast's fragments
hole it: below the waterline water comes in by Torricelli and it settles, swamps and, with people aboard,
sinks; above it nothing until it settles that deep.

### Its voxels go with it (sim/movingBody.js)

A generic moving voxel body; `stampFloat` in `sim/buoyancy.js`. Hull, thwarts, floorboards and oars are
kept in the boat's frame with their material state (temperature, fuel, char, moisture, burning, colour) and
stamped into the grid at its pose whenever it has moved half a voxel (at most ten times a second): the state
is read back from the grid, the old cells emptied, the voxels placed again (a voxel with no room is held off
the grid until the next pose).

- Turned against the grid a voxel may land in two cells: still one voxel, so the gather takes what its copies
  did (the most any one was heated or dried, the most any one was cooled or soaked), not their mean.
- Its planking is placed a little wider where it would leave joints for a liquid: on a pond all over; on the
  sea only where a liquid lies by it (petrol spilt in it, the sea's own cells); elsewhere a plank stays one
  cell thick and catches as it would at rest.
- What lies loose inside the hull (a liquid other than the water it floats in, ash, sand) goes with it.

So a boat set alight at its berth and rowed away keeps burning; one drifting off takes the burning petrol in
its bottom along; one adrift catches from a fire where it drifts; it burns down to its waterline (what is
under the water is quenched, its surface wet, and soaks up water over about an hour); its burnt planking lets
water in and leaves less shell to float on. A pond's water is pushed out of its hull and closes in where it
was.

### The people aboard (sim/boatCrew.js)

Drawn by `render/boatCrew.js` and, for the squads' men, `render/enemies.js`. They sit in their seats (feet on
the floorboards, tilted with the boat) and do their seat's work in step with the boat: the rower pulls
(`boatRow`, its phase the oars' stroke: catch, drive, recovery), paddlers paddle on their sides, the
helmsman's hand follows the tiller or the outboard's handle, a sailing crew hike out over the windward side
(`hikeCrew` moves their loads, so the centre of mass, and that is what rights it), passengers sit, aim and
fire over the side. The model's *people aboard* are drawn as boatmen; you are drawn whenever the camera is
not at your eyes (V in the boat: from outside).

### Kinds of boat

The same hull and physics, driven differently (`sim/boats.js`, the model's *kind*):

- **Outboard dinghy**: the motor spins up against its propeller's torque (rpm from the throttle, idle ~950
  rpm; thrust 130 N a kW × n² × (1 − v / pitch speed) × immersion: ~4 m/s with 7.5 kW), races to its limiter
  when the prop leaves the water on a wave, cavitates shallow, stalls when swamped. Keys: R pulls the cord;
  W/S throttle, A/D tiller.
- **Sailing dinghy**: una rig (7 m²) driven by the apparent wind: the boom sheeted out to at most the sheet's
  angle, lift ⊥ the flow by the angle of attack (stall ~17°) and drag along it, a centreboard's lift against
  the leeway, a rudder that steers only with way on. The points of sail emerge: nothing in the ~49° no-go
  zone, a beam reach fastest; it heels with the side force × the height of the centre of effort against its
  righting moment and the crew hiking out; the boom slams across in a gybe. Keys: W/S sheet, Q trim, A/D
  tiller; the AI beats upwind, tacking.
- **Canoe**: paddled, a stroke on the side that turns it.

Drawn: the sail cambered as it fills and flogging as it luffs, the boom swinging, the outboard turning with
the tiller (tilted up when off), its wash; the paddle; the oars. The hull (`render/rowBoatMesh.js`
`hullShellGeometry`) is the shape it floats by, drawn once outside and once inside; the stripe and the rubbing
strake are a band down each side (FEAT-276: they were one sheet across the boat).

**Their library objects** (`ships/boats/rowboat`, `motorboat`, `sailing-dinghy`, `canoe`; FEAT-276) are made
from this very boat by `tools/authoring/makeBoatFiles.mjs` (its numbers in `tools/authoring/boatFiles.json`):
each kind's preset built by `buildRowBoatMesh`, its hull a closed solid (`closedHullGeometry`: the planking
outside and its inside the hull material's thickness in, the gunwale's top, the transom), its stripe, strake,
floorboards, thwarts, rowlocks and its own fittings each a piece in the world's materials (the motor boat also a
small cuddy cabin and windscreen), its levels of detail the same at fewer stations. `test/boatHulls.test.js`
holds each hull one closed piece of its model's length, beam and depth. (Before, they were baked by a builder
that drew each station's section as a flat sheet: a dozen loose slivers, no hull.)

### Boat sounds (audio/boatSound.js, audio/boatVoices.js)

`boatSound.js` is pure, `boatVoices.js` the Web Audio side. Every boat is heard from its physics, with
distance and Doppler: the outboard's note at its firing frequency (rpm / 60 × cylinders / 2 for a
four-stroke) and loudness from the power it gives, brighter under load and out of the water, its cavitation
hiss, the cord and a stall's sputter; the hull's hiss with speed through the water, the prop's wash, the bow
slapping down on a wave (from the bow's closing speed), water sloshing aboard, grinding aground, the mooring
line creaking under tension; each oar or paddle stroke's catch (rowlock knock, plunge) and release (splash,
creak, drips); the sail flogging when it luffs, rushing when it draws, the shrouds' Aeolian hum (0.2·U / d),
the boom in a gybe; rounds through the hull.

## The aircraft carrier

The carrier floats by the same law (`carrierBody`): a Nimitz hull, 317 m on the waterline and 40.8 m wide
there, 100 000 t with its centre of mass 15 m over the keel, floats ~10.3 m deep with GM ~1.7 m, rolling
(period ~20 s) and pitching only a fraction of a degree in a fresh breeze. Water flooding a compartment
below deck is added at its place: it settles (~0.1 m per 1000 t), lists and trims.

The flight deck and the decks below are built in the ship's frame (walking, the jets landing, the hatches and
every voxel depend on them), so the ship stays still and the **sea moves instead** (`sim/water.js
stepBuoyancy`): the sea level against the hull rises by how much deeper the hull floats than at rest, and its
surface tilts by the heel and trim (the ocean, the flooding through the holes and the HUD go by it). The hull
drawn round the deck (`render/hull.js`) keeps its draft line; the sea comes up it. Its hull is a body in the
rigid world: [Vehicle physics](../vehicles/vehicle-physics.md#what-meets-what-in-the-one-world).

## The sea by its floor and the moon (sim/seaState.js)

What floats on the sea feels the waves as the depth under it has them, and the tide's level
([weather-sky-water.md](../weather/sea-and-shore.md#the-sea-by-its-floor-the-wind-and-the-moon)).

- *Shoaling and breaking*: a boat's waves (without a view: the weather's spectrum) are the open sea's times
  `shoalFactor(depth, Hs, Tp)`: Ks = √(c_g0/c_g) by the depth under its keel (a little lower at middle
  depths, higher in the shallows), no higher than 0.78 of the depth (broken), at least 12 %; worked out
  again when the wind, the fetch or the level changes. In deep water Ks = 1.
- *Refraction*: in water shallower than ~0.4 of the waves' deep-water length the shore's wave takes over
  (`shoreWave`: crests along the depth contours, running in to the shore), felt over the hull as a plane wave
  through its middle; with a view the very waves drawn (render/ocean.js `heightAt`, `oShore`).
- *The tide*: the sea's level rises and falls (`stepSeaState`, once a second); the boats' water level and the
  frigates' (`F.level`) with it, so a boat moored in the shallows lifts off and settles on the sand.
- *The fetch*: a sea over a short fetch is lower and shorter (`waveSpectrum` with weather.fetch): a lake's
  chop rocks a boat more quickly and less.

## The ship on the engine

The frigate's cases (a fire in her stashed hull under way, a shot skipping and breaking her timbers, the sea
through her holes, her rig's lines parting, her sails torn and burning, a ram, a reef, her men thrown down)
are the engine's general laws, each with an engine test (test/shipOnEngine.test.js); the ship's code adapts
its data to them (the plan's ENG-130 … ENG-134: [done](../../plans/history/done-items.md#eng-130), [left](../../plans/PLAN.md#eng-134)). See also
[The frigate](../vehicles/frigate.md) and [Damaged piece by piece](../vehicles/vehicle-physics.md#ships-srcvehiclesshippartsjs).

- **Fire on voxels off the grid** (physics/chunkFire.js `stepChunkFire`): besides a flying chunk, any set of
  voxels with neighbours: `c.place(k, out)` (where voxel k is, world), `c.speed` (the air past it),
  `c.active` (a Set: only those warm enough are stepped), `c.gone(k)`, `c.wet(k, p)` (quenched: under a
  waterline), `c.toAir === false` (its heat kept, the caller's heater carries it), `c.skin === 'grid'` (the
  grid's thin skin by the solid pass's `skinShare`: a bulk voxel lights as the grid's does) and `c.flameFlux`
  (W/m² from a burning voxel onto its neighbours' open faces: a fire creeping along timbers). Returns
  `{ burning, q, fuelUsed, mid }`. A frigate's stashed hull under way is one (src/vehicles/ship/frigateWorld.js
  `stepStashFire`: 25 kW/m², quenched under her waterline).
- **A shot's way through voxels by its energy** (sim/tankGun.js `penetrator({ p, d, budget, step, cellAt,
  cost, perMetre, onBreak, exit })` → `{ left, broken, out, stopped, at }`; `cost` a voxel's energy,
  `PEN_OPEN` for air, `PEN_STOP` for what stops it): the tank gun's penetration and a round shot through a
  ship's side (frigateWorld.js `worldHooks.strike`).
- **A heavy ball on water** (sim/ballistics.js `resolveImpact`, class `waterShot`: a fixed critical angle of
  7° with a sharp edge, 85 % of its speed kept on a skip, a cone of 2°; the ball's own seeded random): a
  round shot skips (src/vehicles/ship/cannon.js `stepBall`).
- **Water aboard by compartments** (sim/buoyancy.js): `makeHold(cells, { open, part, parts, between })` a hold
  of cells (her frame) in parts joined by openings; `stepFlood(h, dt, { toWorld, R, surface, holes, pump,
  add })`: the sea through each hole under the surface at 0.62·A·√(2gh) into its part, between the parts the
  same through their openings, the pumps' outflow, more water poured in (`add`); `holdWater(h, V)`; each
  part's free surface lies level in the world (`lieWater`); `h.at` the water's centre for its load.
  `restOnBed(b, minY, bottom, grip)`: a hull come down on the bed lies there (no deeper, its motion damped).
  A frigate's leaks (src/vehicles/ship/damage.js: two sides, the well between them; foundering, her ports as
  holes) and the submarine's flooding (src/vehicles/sub/sim.js) are these.
- **Rope by its breaking load** (sim/lines.js `RIG_HEMP`, kinds `hemp_<role>`: shroud 250 kN, stay 300 kN,
  sheet 70 kN, brace 50 kN …): `haulLine({ kind, length, mass, points })` a short line hauled by a load at
  its end, `pullLine(N, F, dt, wear)` → its tension; it parts where the solver's tension passes its breaking
  load. Her rig's lines near the eye (src/vehicles/ship/parts.js).
- **A cloth's own fire** (sim/lines.js `igniteNet`, `stepNetFire(N, dt, { rate, wind })`, `netBurnt`): per
  point a burnt share; it spreads to the points next to a burning one, up three times as fast, down a third,
  fanned by the wind; threads with both ends past half part (why 'fire'); every 16th burnt through a
  `burningScrap` event. A sail's burning (src/vehicles/ship/parts.js `igniteSail`).
- **A sail's damage is its net's** (src/vehicles/ship/sails.js `tearSail`, `sailNet`, `readTorn`): a tear opens the
  net's threads in its tear order (`tornOf`), far off on a coarse net kept unstepped (lod 'still', not
  drawn) that the sail's load goes on widening (`tearTo`); its `torn` read back from it. See
  [Lines, cloth and soft bodies](lines-cloth-and-soft-bodies.md).
- **Hulls meeting hulls and the bed** (physics/hullContact.js): `ramContact({ mA, mB, vrel, e, qB })` →
  `{ J, E, EA, EB, holeB, holeA }` (J = (1 + e)·μ·v, ½μv² shared 70 / 30, a 0.3 m² breach under 1.2 m);
  `bedContact({ M, vp, rock })` → `{ J, E, hole, stop }` (rock: her way off her, a 0.4 m² hole over
  0.8 m/s; sand or mud: a 2 % drag, no hole). src/ai/commanders/naval.js `stepCollisions`, `stepGrounding`.
- **Ragdolls in a moving frame** (sim/bodyRagdoll.js `makeFrameWorld({ boxes })`, `standingRagdoll`,
  `stepFrameWorld(S, dt, R)` (gravity turned into the frame by its rotation R), `settleFrameBody`;
  `snatchMan`, `releaseMan`, `stepSnatched`: a man held to a moving point by a ball joint). A ship's deck
  (src/vehicles/core/aboard.js) and the kraken's arm.
- **The engine imports no ship**: world steps are registered from outside (sim/worldSteps.js
  `onWorldStep(slot, name, fn)`, `runWorldSteps`; the slots 'ships' and 'yards'), a flung body's fall on a
  frame (sim/flung.js `frameFalls`), the kraken's prey (sim/kraken.js `PREY`: her shape and what its blows
  do, filled by src/vehicles/ship/register.js), the cloth cut on sails' nets (sim/clothCut.js).

## Limits

- Boats cannot run up a beach; the wake does not move the water surface.
- Open boats in a gale: at 20 m/s the hull spray breaks ~80 % of crests on them at full height (whitecaps
  cover ~10 % at sea), each dumping 0.5–2 m³ aboard, so a launch lying ahull beam-on (`f.seamanship = false`)
  goes over in 13–65 s (in seaSpray, cast off and drifting into the surf, ~15–20 s). A rowed launch makes no
  way against a 20 m/s gale (blown to leeward at ~2.7 m/s on the edge of the safe way). Bailing is not drawn
  (no bailing clip; the bracing is, the `boatHike` lean), nor the sea anchor and its line. Only a boat with a
  man seated at its oars or tiller is steered to the seas (a scene's `crew` boatmen are loads: they brace and
  bail, nobody steers). The rowBoatHull floor is flat (no deadrise), so water aboard spreads with a wide free
  surface.
- The drawn sea is not sheltered (render/ocean.js and its shader: the open sea's waves in a harbour's lee): the
  boats there ride lower waves than are drawn round them (FEAT-49). In the page the sea stands still while the
  world is held (it is on the world's clock) and runs ×40 at ×40.
- A boat's restamp: the hot gas and flames over it stay where they were as it moves (the fire makes new ones
  where it is); each restamp makes the world rebuild its list of solids.
- The ship's hulls are not yet bodies in the shared PhysicsWorld and the links between ships (grapnels,
  fouled) are not joints (their laws are the engine's; ENG-135); shipFire.js's combustion is not yet the
  engine's (ENG-136).

## The page and node on the same sea (FEAT-49)

In the page the boats float on the sea drawn (render/view.js `world.waveAt`: render/ocean.js heightAt), and now
at the world's own time (`world.time`; the sea drawn at it too, `ocean.update(world.time)`; `world.waveTime`
the same clock for the hull spray, the wave impacts, the frigate). Before, it was the view's clock, set once a
frame after the frame's steps (fixed 1/60 s steps, several a frame: sim.tick): the steps of a frame found the
waves held still and the next frame's first one found them jumped a frame on. A boat's damping is its motion
through the water (stepBody reads the water's rise and roll under it from one step to the next), so each jump
read as the sea racing past it at Δη/(1/60 s): at 10 frames a second the moored launch in seaSpray at wind 20
had 5.5 m³ aboard within 10 s and lay over at 50–130° (on its clock: under 0.1 m³, 4–37°, as node). And the
drawn sea is the open sea's (no shelter in render/ocean.js): a boat on it is floated on it lowered by the
shelter where it lies (sim/seaShelter.js), as on the weather's waves. test/seaBoatsPage.test.js.

## History

[PLAN3 BF](../../plans/history/plan3-ba-bz.md#phase-bf--open-boats-afloat-stability-the-water-aboard-buoyancy-tanks) ·
[PLAN3 CX](../../plans/history/plan3-ca-cz.md#phase-cx--water-on-the-land-and-the-sea-by-its-floor-run-off-mudflows-evaporation-floods-waves-tides) ·
[PLAN3 GN](../../plans/history/plan3-ga-gq.md#phase-gn--the-ship-on-the-engine-shipengine)

## Moored fore and aft

A rowing boat with `mooredAft` is tied at its stern as well as its bow (physics/boatCore.js), so it lies along the stage
instead of swinging round (the fantasy's boats, FEAT-277). An island's sea has its own fetch (the scene's weather
`fetch`, km): the fantasy's 10 km, its boats no longer heaving on the open sea's waves.

## The camera through the sea's surface

The orbit camera goes through the surface the way it is moved: zoomed or orbited down it goes under the water, up it comes
out; standing still it is kept on the side it is on, off the moving wave (render/seaEye.js, FEAT-282).

## No sea inside the hull (FEAT-320)

A boat dipping on the waves no longer shows the sea inside its hull: every water's surface is cut away inside the nearest
hulls by their own shape (sim/hullMask.js, the `hull.half(x, y)` they float by), the same for every boat and ship; the sea
shows inside only where it is let in (holed or green water: up to the water aboard's level; swamped or sunk: all of it).
See the water engine's [no sea inside an open hull](../weather/water-engine.md#no-sea-inside-an-open-hull-feat-320).

## A ship's boats and men when she goes down (FEAT-312)

An abandoned ship's boats are hoisted out of her booms (or torn free as the sea reaches them) and then float as bodies of
this model on the waves (sim/shipWreck.js, numbers in src/files/rules/shipWreck.json); the dead in the water float face
down by their own buoyancy on the waves. See the [kraken's wreck](../creatures/sea-creatures.md#the-ships-part-is-her-own).
