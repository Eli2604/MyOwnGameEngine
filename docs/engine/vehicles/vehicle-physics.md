# Vehicle physics

How the vehicles live in the shared rigid-body engine, what they shake and push, how ships and vehicles
are damaged part by part, the one collision/damage/ram path every kind shares, and how each vehicle is
drawn from its library file. The engine itself is in [Rigid bodies](../physics/rigid-bodies.md).

Main files: src/physics/vehicles.js, vehicleCore.js, carCore.js, boatCore.js, heliCore.js, peopleCore.js,
shipCore.js; src/sim/cars.js, crush.js, suvParts.js, vehicleForces.js, shake.js; src/vehicles/core/damage.js;
src/vehicles/ship/parts.js; render/objectFiles.js.

## Vehicles on the rigid-body engine

### Vehicle adapters (physics/vehicles.js)

Each vehicle can be one chassis body plus a force generator, meeting debris, crates, ragdolls and the voxel
world through ordinary contacts:

- `RaycastVehicle(world, chassis, { wheels })`: per wheel a ray down the chassis from its mount, a
  spring–damper strut, tyre grip in the ground plane (lateral slip curve, drive, brake, rolling resistance)
  inside the friction circle μN, the forces at the contact (and back on a body it stands on).
  `controls = { throttle, brake, steer }`. Tested: settles on its springs, drives, steers, brakes.
- `RotorForce(body, { hub, axis, maxThrust })`: collective thrust along the cyclic-tilted rotor axis at the
  hub, rotor reaction and tail-rotor yaw torque; `hoverCollective()`.
- `HullBuoyancy(body, { cells, level })`: buoyancy from a hull's own displacement cells.

(The boats and the helicopter do not use RotorForce / HullBuoyancy: see below.)

### The vehicles on the core (physics/vehicleCore.js, carCore.js, boatCore.js, heliCore.js)

Cars, boats and the helicopter run on the engine by default (`VEHICLE_PHYSICS` in vehicleCore.js: 'core'
for all three). `v.physics = 'legacy'` puts one vehicle back on its old model; the environment variable
`VEHICLE_PHYSICS=legacy` does it for all of them in a headless run. (The SUV's own per-wheel model is
`'multibody'`, the tank `'tracked'`, the bike `'bike'`.)

**One world.** A sim World has one `PhysicsWorld` for everything (`sharedWorld(w)`: `sim.rigid`'s when it is
on, else one made on demand and taken over by `sim.rigid` if enabled later): cars, boats, helicopters,
debris chunks, loose things, fragments, ragdolls, the people near a moving car and the carrier's hull. Each
body has its own view of the grid (`body.collider`):

- the vehicles' `vehicleCollider`: not liquid, not grass / leaves / snow, not a vehicle's own stamped
  voxels, the world's edge a wall;
- the boats': only the hull's points;
- the debris': the grid without the vehicles' stamped voxels (a chunk hits a car's body, not its voxels).

Collision groups (`GROUP`, `MASK` in vehicleCore.js): people meet cars only; the carrier's hull meets
boats, helicopters and debris.

**The frame.** In a simulation frame (`motionStep`: `beginVehicleFrame` … `endVehicleFrame`) each kind does
its part before the step (the boats' models, the drivers, the pilots, the debris captured), the world steps
**once** for all of them, then each takes what it did (`stepVehicles(w, PW, bodies, dt, post)`). Outside a
frame (a test stepping cars, boats or a helicopter alone) the world steps at once with only those bodies
moving and the rest held as obstacles (`stepAlone`). A car or boat stepped outside a simulation gets a world
of its own on its `env.ground` as a heightfield, or open water.

**Cars, by forces** (`carCore.js`):

- The chassis is a convex box (bevelled underneath) from the ground clearance to the roof; mass `massOf(c)`
  (load and fuel, kept up to date); centre of mass at carSpec's `cgX`, `cgH`.
- Four spring–dampers (~1.6 Hz, ζ 0.55, preloaded with the static weight: at rest the model origin is on
  the ground) push along the ground's normal at the wheels. The ground under each is `env.ground` (voxels,
  ruts, sinkage, per-wheel grip from `sim/groundContact.js`).
- Every substep the force generator runs carPhysics' `subStep` (drivetrains, EV / hybrid, ESP, steering,
  brakes, tyres) at 1/120 s (1/240 s below 4 m/s, where the tyres are stiffest) over the body's velocity
  (`env.core`: it does not move the car), with the axle loads from the springs (a wheel in the air grips
  nothing; load moves across in a turn). The velocity and yaw-rate change it makes, less the slope's pull
  (gravity's job), is applied as a force at the ground under the centre of mass and a torque about the
  vertical. So it dives under braking, leans in a turn and, with enough side force for its track and
  centre of mass, rolls over (a jeep turned hard across a 20° slope; not a low car, not on the flat).
- What it hits is a contact (voxels, the other cars' bodies): each impact (closing speed, point, normal,
  material) goes to `sim/cars.js` for the damage, the crash sound, crushed cells and `sim/impact.js`; two
  cars exchange momentum through the contact.
- A parked car's body sleeps. `c.x` … `c.roll`, `c.vx` … are the body's; written from outside they are taken
  over (placed, set moving).

**Boats and the helicopter, by tracking** (`boatCore.js`, `heliCore.js`): the model moves its vehicle
(Archimedes over the displacement cells on the waves, water aboard, added mass, drift, wind, oars, outboard,
sail; the pilot model and the failures' descents), the body is given the velocities that take it there
(`trackPose`) and the world steps. With nothing in the way it arrives exactly; what a contact or joint
changed (`trackedChange`) goes back into the model's velocities.

- A boat's hull is the convex hull of its lines (mass, G, inertia from `updateMass` with the water aboard);
  boats bump each other; the painter is a rope `DistanceJoint` from the stem to the ring (`f.mooring.taut`,
  `.tension` from what it takes out). Against the voxels only the hull's points; soft beds (sand, mud, soil)
  are left to `groundContact`'s furrow. A boat built touching a pier collides with nothing until clear.
- The helicopter's airframe (cabin, tail boom, two skids; the centre of mass high in the cabin) is carried
  while it flies or stands. Flown or tumbled into something above the ground (a wall, its boom into the
  ground) is its crash; `crash()` decides how hard and lets it go: a free body with the velocity and spin it
  hit with, landing on its skids or tipping onto its side or roof. The wreck lies where the body rests.

### What meets what in the one world

- **Helicopters** meet each other, the cars, the boats and the carrier's hull. Flown into one another both
  crash (their models decide how hard) and tumble on as free bodies; one coming down on a car presses it into
  its springs and dents it (the car's impact code, by the energy of the hit) and the wreck lies on it; skids
  on another body (a car's roof, a boat) are the model's ground while they touch (`h.core.under`). The
  airframe's mass follows the fuel burnt (`heliBodyMass`).
- **Debris** (sim.rigid's chunks, fragments, loose things) hitting a car pushes it and dents it (`c.dents`,
  `c.struck`, damage by the impact's energy, a knock heard); a boat or a helicopter takes the push in its
  model's velocities (`trackedChange`).
- **Explosions** push every vehicle body in range (`blastVehicles`: as debris, v0·k·√(2m), at the point of
  its box nearest the blast and square to that face, so a charge under one side rolls a car over); a car is
  damaged by it ((Δv / 5)²); a boat or a flying helicopter takes it in its model's velocities.
- **People** near a moving car are upright capsules of 85 kg (`physics/peopleCore.js`) held where they
  stand: the car gives up his share of its momentum through the contact; above 2 m/s he is knocked down
  and hurt (sim/impact.js; you: a hit) and thrown off its side, slower he is pushed aside.
- **The carrier's hull** (the whole ship round the deck's slice: `physics/shipCore.js`, a static compound of
  convex sections from the drawn lines, `physics/floating/carrierLines.js`) stops a boat against its side or transom
  (a knock on steel) and a helicopter flown into it.
- **Cars and boats** meet each other on a ramp or a beach like any two bodies.

The solver applies restitution as a velocity target per contact from its closing speed before the solve,
all of a manifold's points together (simultaneous passes, then sweeps alternating in direction): two cars
hit square bounce back square.

### Cost

In ms of CPU per simulated second, against the old models: a car alone about equal; a car in a voxel street
~0.75–1.0×; a boat ~1.0–1.2×; a helicopter ~1.4–2× of a tiny 0.1–0.3 ms; parked cars asleep ~0.07 ms each.
What keeps it there:

- a vehicle keeps a free box round it; the grid is scanned again only when it leaves it, at most every
  0.1 s (`worldFreeOf`);
- the grid's exposed corners come from a one-pass occupancy of the box (`gridCornersIn`);
- a carried body with nothing in its way to its target is put there without the world's steps (`clearWay`);
- a world whose moving bodies all sleep is not stepped; no island search when no body is ready to sleep;
- the tyres at 1/120 s on the move; few allocations (inertia, AABBs, the car's scratch).

test/vehicleWorld.test.js checks the budgets.

## What the vehicles shake and push (sim/shake.js)

Every vehicle heavy or loud enough is a source of the shake field
([Impacts and quakes](../physics/impacts-and-quakes.md)), gathered ten times a second from `w.cars`,
`w.helis` and `w.flights`:

- **The tank** (and a truck over 3.5 t): tracks and weight through the ground, ~0.3 + 0.28 v mm/s at 10 m
  (~3 mm/s at 9 m/s), carried far on rock, less on soil, least on sand and mud. Felt ~200 m off on soil (a
  `'rumble'` noise the AI hears, `feels(w, p)` for one lying down): the camera shakes as it passes, a pond
  ripples, the leaves shiver, cups rattle and creep, dust comes off the ground.
- **The helicopter**: its rotor wash, vi = √(m g / 2ρA), down under the disc and out along the ground in a
  ring (strongest under ~2 rotor radii of height): grass flattened out from under it, trees leaning away,
  leaves and litter whirled, dry sand and dust blown out; over water a ring of spray and ripples. Its
  blades' beat is felt in the ground under a low one.
- **The jet**: a low pass leaves a wake down and out from its path (trees bent and swinging back, litter
  lifted), a trail of spray under 30 m over water; supersonic, a boom every two seconds along its carpet
  (windows rattled, a weak pane broken under a very low one, the double crack heard).

## Damaged piece by piece: ships and vehicles

### Ships (src/vehicles/ship/parts.js)

On top of the sea battle's damage (src/vehicles/ship/damage.js: hull soundness, holes and the sea through them,
torn sails) and her fires (src/vehicles/ship/fire.js), src/vehicles/ship/parts.js keeps what is left of her part by
part, and her own step feels it (src/vehicles/ship/frigateSim.js: a sail's `s.keep`, `ship.rudderK`,
`ship.partLoads`). Stepped under way from src/vehicles/ship/frigateWorld.js after her fires: ~0.05–0.13 ms a step
(the first ~1 ms, building her index of lines by mast and side). See also [The sea battle](sea-battle.md).

- **Lines** (`ship.parted`: id → { by, t }). Parted by:
  - a ball passing within `PARTS.shotR` (0.35 m) (`rigStruck` → `shotThroughLines`: the ball's step against
    each line's rest polyline, boxes first);
  - a blade (`cutLine(sim, F, id, 'blade')`), an arrow (25 % chance within 0.1 m), a sail burning on them;
  - overload: its tension (src/vehicles/ship/rigging.js when near, or its sail's pull) over its kind's breaking
    strength `PARTS.breakN`, the engine's hemp kinds (sim/lines.js `RIG_HEMP`: shroud 250 kN, stay 300 kN,
    sheet 70 kN, brace 50 kN). Near the eye such a line is an engine line hauled by the load (`haulLine`,
    `pullLine`) and parts where the solver's tension passes its breaking load; far off, over it for
    `PARTS.overT` 1.5 s.

  A sheet or tack gone: the sail flogs (draws `PARTS.flog` 15 %, and in a breeze tears itself to rags); a
  brace: it draws 60 %; the halyard or jeers: the yard comes down and cannot be set; a shroud, backstay or
  stay: its mast is held the less.
- **Masts.** Each holds in bending what its spar and standing rigging hold (`PARTS.mastM`: main 6.0 MN·m
  about the upper deck, fore 5.6, mizzen 2.2) × (0.05 + 0.95·support^1.5), support = ¾ its weather shrouds'
  and backstays' share left + ¼ its stays' (or backstays', as the pull goes). The load: each of its sails'
  pull × its height over the deck. Over it for `PARTS.mastT` 4 s it breaks (`dropMast`): over the side to
  her low side, its sails and lines with it (`ship.mastFall`, drawn falling by render/shipWreckage.js). All
  plain sail in a 14 m/s breeze loads the main ~1.9 MN·m; its weather shrouds shot away, it goes. The sails
  over the cap pull it about the cap (`PARTS.topM`): over that they blow out of their bolt-ropes (tatters) —
  a 22 m/s gale takes her topgallants, her masts hold.
- **The wreckage alongside** (`F.wreckage`): the fallen mast held by its rigging: its weight on her chains
  on that side (6×10⁴ N: she lies over to it) and its drag (½ρ·9 m²·v² at her side: she slows and her head
  swings), until her men cut it away (`PARTS.cutAway` 45 s × her carpenters' skill). In a calm she heels
  ~0.02 rad to it.
- **Sails.** Holed or torn, a breeze over 160 Pa on the cloth splits them further; over 650 Pa for 1.5 s
  they blow out. Burning (`igniteSail`: a fire arrow, her deck's fire up the rigging, the sail below): the
  canvas goes at 0.012 + 0.0016·U a second (~35 s in a 10 m/s wind); what is burnt draws nothing; at 0.35 the
  sail above catches, at 0.5 burning scraps fall on her deck below (a fire there), at 0.8 its sheets and
  halyard burn through, at 1 it is gone.
- **Her deck's fires spread** (src/vehicles/ship/fire.js `F.fires`): one over 2.2 m sets the planking downwind
  alight every 8 s; burning 50 s on her upper deck it burns through to the gun deck (`F.deckHoles`); on her
  gun deck over a cargo that burns (rum, oil, cloth, timber, grain) it grows faster and eats the cargo. Her
  fire party douses × its skill.
- **Her rudder** (`D.rudder` 1 → 0): a strike under her counter, low at her stern (aft of `DAMAGE.sternX`),
  takes 25 % and more; `ship.rudderK` limits the rudder to that share of its throw (frigateSim.js controls);
  gone, she cannot be steered. `repair(ship, 'rudder', k)`.
- **Her gear and load** (`F.load`: { cargo: { kind, kg, secured }, powder, shot } kg; the frigate model's
  *Her cargo*, *Powder*, *Round shot*): over what her lines were drawn for (`LOAD_STD`: 6 t powder, 30 t
  shot) she sits deeper (120 t of grain: 0.26 m), less lifts her; each gun fired takes its 2.7 kg charge
  and 8.2 kg ball; an unsecured cargo heeled past 15° shifts to her low side and stays (she lists). Her
  magazine blows up only with 200 kg of powder or more, with the powder's energy (3 MJ/kg).
- **Fire arrows on her** (`arrowAboard`, asked by frigateWorld.js `missileHitsHer` for every arrow
  sub-step over her): into a sail set (alight, 75 %), a line (cut, 25 %), a man on deck (a blow via
  sim/injury.js; burning, a fire at his feet: `m.burning`), her deck (a fire, 40 %, a third of that in the
  rain).
- **A blast in her rig** (`blastAboard`, asked by frigateWorld.js `shipBlast` for every burst near her: a
  shell, a grenade, a mine): within 2.5·∛(E / 1 MJ) m her lines parted, her sails torn (and alight, a heavy
  one), a mast within half that of its foot struck; over 20 MJ it breaks.
- **Her carpenter's party** (`F.damageControl`, or a crew rated by skill): the wreckage cut away first, then
  a hole plugged every 40 s, then a line spliced every 20 s (sheets and halyards first), × their skill.
- **Mended** (`repair`): 'lines' splices `ship.parted`; 'masts' clears the fall, the wreckage and the lines
  up to it; 'rudder'. `partsState(F)` says what is left (parted, masts, falling, wreckage, each sail's
  torn / burn / keep / lost / burnt / flogging, rudder, water, leaks, fires, load).
- **Drawn** (render/shipWreckage.js, from render/frigateSail.js): a falling mast (spar, yards and the rags of
  its sails pivoting over the side about its stump, faster and faster, lying half under alongside, its
  shrouds to her chains; cut away, it drifts astern and sinks); a sail burning (flames over its cloth, a
  column of smoke downwind, a glow); a parted line hanging from its upper end, streaming to leeward
  (`dangling`).

### Vehicles (vehicles/core/damage.js)

On top of a crash's harm (sim/suvParts.js `crashDamage`) and the hit zones (sim/ordnance.js `carHit`), each
hit on a car, SUV, truck or tank finds the part it struck (`partAt(c, zone, local)`) and hurts it
(`vehiclePartHit`, by `PART_HP`: a wheel 30, a track 150, the engine 160, the steering 70):

- a tyre holed (sim/tyres.js: it goes down by its hole, a heavy hit bursts it; pull, drag and the rim are
  the dynamics', no input pull: see [Cars: tyres](cars.md)); a wheel broken (at 1: the rim on the ground,
  it drags and pulls hard, ≤ 5 m/s);
- a tank's track (low on its side) thrown at 1: that side drives nothing, the tank only slews round the dead
  track (sim/tankDynamics.js); both thrown: it cannot move;
- the engine: its power falls with it (`W.power`: the tank's drive, the throttle held to it), dead at 1;
- the steering (a front corner low in the engine bay; a tank's final drives at its back): sluggish
  (× 1 − 0.6·s), jammed where it was at 1.

Whoever drives feels it through `wreckInput` (sim/suvParts.js → `partsInput`). `partsOf(c)` says what is
left.

## One vehicle physics path

Every vehicle kind meets the ground, other vehicles, structures, props and people, and takes damage, through
shared code where it can.

### How each kind meets the world

| kind | ground contact | other vehicles | structures (voxels) | props | people | damage | crushing, debris |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **car, van, truck, bus** (public/library/models/car.json; the city's buses near you are these) | the core (physics/carCore.js): a chassis on four springs over `env.ground` (sim/cars.js `smoothGround` → sim/groundContact.js `wheelContact`: ruts, sinkage, grip) | the core's contacts with every other core car (`carsCollided`) | the core's contacts with the voxels (`vehicleCollider`) → `hitSomething` | dynamic bodies in the same world (`struck`: debris, a drum, a boat) | bodies near a moving car (physics/peopleCore.js `peopleNear`, `runOver`) | `crashWatch` (Δv) → sim/suvParts.js `crashDamage`: crashDeform, crashGlass, tearOff, wheels, engine; `damage` by the impact | `ramStructure` |
| **SUV** (sim/suvDynamics.js, its own per-wheel model) | its own wheels on `env.ground` | `collideCars` | `collideWorld` (planar: put back, the closing velocity taken out) → `hitSomething` + `suvImpact` (its parts) | voxel props as voxels | `collidePeople` | as a car, plus its parts (`suvImpact`, sim/suvParts.js) | as a car |
| **tank** (sim/tankDynamics.js) | the ground under its tracks, riding up what is lower than its climb (`CLIMB` 1.1 m) and a crushed car (`rideHeight`) | `collideCars`; a car under its bow by rule (sim/tankCrush.js) | `crushAhead` → sim/tankCrush.js: a bending check per probe across its bow (`breaksInBending`, mass vs push: blocked), the rest broken out | `crushLoose` (drums, crates flattened), saplings snapped | `collidePeople` | its armour: a twentieth of a car's | the car crushed by rule (roof to the sills: `CAR_ROOF`), the structure by `ramStructure` |
| **bike** (sim/bikeDynamics.js) | its own two wheels | `collideCars` | `collideBike` → `hitSomething` | as voxels | `collidePeople` | the rider thrown (sim/occupants.js) | none |
| **boat on land** (sim/boats.js, physics/boatCore.js) | its keel's furrow in the soft beds (sim/groundContact.js `boatGround`; the boat collider has no beds) | other boats' bodies | its hull's points against the voxels | bodies | none | sim/shipDamage.js for ships | none |

### The shared path

- **Collision** (sim/cars.js): core cars meet each other through the core's contacts. Every pair across the
  two paths (a core car against the SUV, a tank, a bike) goes through the same box test and impulse as the
  own models' (`collideCars` with a pair filter, after both have stepped; what it moves of a core car
  reaches its body at the next step through `adoptWrites`). A tank driving onto a car ahead of it is left to
  its crushing rules (`ridden`), not pushed apart.
- **Damage between vehicles** (`vehiclesMet`, the core's contacts and the boxes alike): each takes the
  change of speed it felt, Δv = v·m_other/(m_a + m_b)·(1 + e), as the wall crash that stops it as hard
  ((Δv/1.2 / 26)², a tank a twentieth), the SUV its part there, a battery's cells crushed; one impact (the
  sound). The crush, the glass, the parts and the people follow the Δv each felt (`crashWatch` →
  `crashDamage`).
- **Structures** (sim/crush.js `ramStructure`, for every vehicle, from `hitSomething` and the tank's
  `tankCrush`; also the dragon's charge, fall and tail: ai/dragonWalls.js, a push straight down laying the
  patch flat):
  - the structure's share of the energy the vehicle brings (`RAM_SHARE`: a car's crumple zone takes 60 %, a
    tank's hull 15 %, a dragon's body 45 %; the vehicles' numbers now come from their rig files, see
    [Their rams](#their-rams-are-their-rig-files-too)) breaks out the voxels of the face it presses with
    (bumper to bonnet across its width; a tank's glacis over what its tracks climb), nearest first, each
    costing its tensile strength × its volume × `RAM_WORK` (0.06: calibrated on the SUV's ram through the
    test track's brick wall at 14 m/s);
  - what is left cracks the next one (`w.crack`, counted against it next time: a push that cracks it a
    little each tick breaks it in the end);
  - what breaks comes away as rigid lumps of up to four voxels where the world has rigid bodies (bricks,
    blocks), else as flying voxels, thrown on along the push fast enough to clear their own cell; dust goes
    into the shared dust volume (sim/groundDust.js); the place is marked for the load check
    (`markDamaged`, sim/collapseMarks.js), so a lintel, floor or roof that lost its support sags and falls;
  - not the ground, liquids, steel plate, nor any vehicle's own voxels;
  - the tank's bending rule (`breaksInBending`, too heavy to shove) stays the limit: what does not break by
    it stops the tank; what does is broken out by the work its tracks do over the tick (push × the way it
    went), the tank slowed by that work against its 62 t (F = E / (u dt)), its tracks driving it on again.
- **Ground contact**: each kind keeps its own ground model (the core's springs, the SUV's wheels, the tank's
  tracks), all over the same `env.ground` (sim/groundContact.js).
  - A core car's wheels are drawn where its tyres meet the ground (render/cars.js `wheelLift`: the chassis
    dips up to ~0.16 m on its springs braking or loaded).
  - A tank climbs only what is lower than its `CLIMB` (sim/tankCrush.js) unless it is the ground or a heap
    of rubble (what broke away and landed is marked `F_BROKEN`, sim/vessels.js and the rigid chunks:
    `voxelGround` says `rubble`), no steeper than ~37° for the way it went; what lies on a vehicle (bricks on
    its deck) is no one's ground (`voxelGround`).

### Details in the scenes

- **The exhaust** (render/carWinter.js): each frame's puffs are strung along the way the pipe went in the
  frame and aged by it, each fainter, the vapour a veil (no dense ball behind a car at low frame rates).
- **A crushed car's steering wheel** (render/cars.js) goes down with the roof and into the dash once it is
  folded in.
- **Broken pieces clear their cell**: every piece knocked off by `crush` and `ramStructure` is thrown fast
  enough to leave its own cell (on a 1 m grid they would fall back into it).
- **Ash** is as much as is left (its share of what burnt at its own density, sim/simulation.js; charcoal,
  which burns on, keeps its cell): a film at the temperature of its surface, cooling as the fire passes.
- **A man under armour** (`inCar` a tank) is skipped by falling bricks (ai/enemies.js `debrisHits`,
  sim/collapse.js).
- **The house on the tank's lap** (scenarios.js armourRange: a furnished brick house, 7 × 5 m, at
  (116, 73.5), gable ends square to the leg from (122, 65) to (110, 82); the lap's 'ram' legs straight
  through it): the tank, 5.6 m/s before it, is slowed to ~1.5 m/s breaking out ~100 voxels (walls, windows,
  furniture), the roof and what the walls held fall by the load check (~90 more), and it rides on over the
  rubble and the slab (up 1.5–3 m on the 1 m grid) back to its speed. A heavy one (concrete, 0.5 m walls,
  two storeys) stops it at its wall (test/oneVehicles.test.js).
- **winterRoad (winterPass)**: two cars meeting on the bridge's ice both crumple (0.31 and 0.18 m); the end
  of the parapet breaks at ~8.5–11 m/s (nothing comes off at 4.5 m/s).
- **suvTrack**: its crash is the reference (the Δv, the crush, the parts, the driver through the
  windscreen: test/carCrash.test.js); the wall loses ~34 cells at the first ram, thrown on as rigid lumps.
- A head-on at 10 m/s each between the red car (1.4 t) and the box van (2.2 t): the car thrown back at
  4.5 m/s, crushed 0.54 m, windscreen crazed, parts and fluids on the road, steam; the van 0.32 m.

### Cost

Node, the whole step at 1/30 s (bench script was `%TEMP%/claude/oneVehicles-work/bench.mjs`): winterPass
60–77 ms a step (machine noise ±5 ms; the vehicles' own code — cars.js, carCore, groundContact, the physics
world and the voxel collider — ~0.2 ms a step of it from the shared path, most of that `voxelGround`'s look
at what a ground voxel lies on); armourRange ~21.8 ms a step with the house. The cross-path collision is a
box test per pair across the paths, only when a scene has both kinds; `ramStructure` runs only at an impact
or a tank's push (well under a millisecond for a car's ram on the 0.25 m grid or a tank's tick on the 1 m
grid).

## Drawn from their files

The jet, the rocket truck, the tank, the helicopter, the plain car (and the jeep, the truck, the cart), the
luxury SUV, the shaped cars, the motorcycle and the bicycle, the train, the drones, the world's catapult and
the city traffic's bodies are drawn from their 📦 library objects, not built in code: the file
(public/library/objects/<id>/: object.glb, its levels lod1.glb and lod2.glb, entry.json) is the source the
user edits; its rig file (public/examples/rigs/<name>.rig.json) moves it.

- **render/objectFiles.js** reads a file once through render/fileModels.js `fileModel` (the shared reader:
  node or a page, a page's newer 📦 copy; `loadObjectFiles`; main.js reads every file the world's renderers
  draw from, `drawsFrom`, before a scene opens) and makes it ready to draw rigged: each region of the glb its
  own compact geometry (its own points, a 16-bit index where it fits; shared by every copy, never disposed by
  one), its look (the render/materials.js kind and options it was made with, kept by the bake: `looks`), and
  its pieces. `objectModel(id, { tint, unique, apart, level })` is a copy to draw: its pivots
  (entry.rig.pivots, nested by their parents) as nodes, each piece under its pivot, a mesh per region per
  level built when that level is first wanted; `lodAt(x, y, z)` picks the level by its size on screen
  (render/lod.js); a level whose materials were merged is drawn whole. Materials come from `mat()` (shared)
  or `matUnique()` (`unique`: for parts that darken with damage); `tint` recolours a kind (the paint) from
  the colour the file was made in.
- **The jet** (render/jetMesh.js, jet.rig.json): canopy and flaps are the file's pivots, driven by the rig's
  joints (`canopy`, `flaps`); its parts (wings, tail, fin, engine: the pieces that darken with damage,
  `shadeJetPart`), gear, eight rockets, paint and anchors (the flame, the glow, the pilot) are the rig
  file's. The afterburner flame stays a code effect.
- **The rocket truck** (rig/rocketTruckMesh.js, rocket-truck.rig.json): turntable, cradle (on the turntable)
  and the six wheels are pivots; the tubes are pieces, drawn in the rig's `emptied` look once fired; the
  muzzle flash at `anchors.flash`.
- **The tank** (rig/tankMesh.js, tank.rig.json): hull, turret and gun (its recoil a slide in code), seven
  road wheels, a sprocket and an idler a side on their pivots, off the springs with the return rollers. Near,
  the track's shoes run round their loop (an instanced code effect); at its farther levels the file's still
  track is drawn instead and the shoes are not posed.
- **The helicopter** (render/heliMesh.js, heli.rig.json `heliMesh`): fuselage, glass, engines, skids and tail
  as pieces; main rotor, its four blades (each its flap, about its own chord), the tail boom, the tail rotor
  (on the boom) and the two sliding doors are pivots (the doors' a slide), driven by the rig's joints
  (`rotorAngle`, `tailAngle`, `droop`, `doors.L/R`). The panels' texture and bump are the file's (the bake
  keeps the builder's uv and its DataTexture as the region's map, a PNG in the glb; the look says
  `map: 'own'`, `bumpMap: 'own'`). The stub and torn end the boom leaves are pieces shown when it is shot
  through; the falling boom and a flying blade are the same file with only those pieces shown. Its far level
  keeps its pieces (no merged materials: rotors turn and blades hide at every distance;
  objects/exampleLevels.js). The blur discs, the door guns and an armed one's weapons stay engine effects;
  its detail is its levels.
- **The plain car** (rig/vehicleMeshes.js `buildCarMesh`, car.rig.json `carPlain`): one file
  (vehicles/road/plain-car, made at the car model's defaults, 4.2 × 1.8 × 1.45 m) for every plain car, jeep,
  truck and cart, sized by its rig's `sizes`: pieces stretched to the car's length and width about the
  file's origin (a door about its hinge, along its length only), glasshouse and roof (`cabin`) also to its
  height above the belt line; door hinges and wheel pivots placed along it and kept at its sides (`edge`);
  the wheels (a spin in a steer, the file's pivots, each turning its own rim and tyre) and the roof gun
  (`own`) at their own size, the gun at a fifth of its length behind the middle on its roof. Paint and glass
  are its own per car (render/cars.js chars the paint, cracks the glass), the doors a shade darker, the seats
  in its upholstery; `show` draws the roof gun (MG or HMG), the fuel tank and the electric pack only when
  its parameters say so. Bumpers and headlights are their own pieces, so a crash tears them off
  (render/crashDamage.js `hideTorn`). A crash folds the shell's pieces (`dent`): render/crashDamage.js
  `splitLong` divides a region's triangles where the blows reach (an edge split at its middle by its length
  alone, so twins either side split alike and nothing gapes; again as later blows reach further; the glass
  whole, its holes cut from it): ~17.7k triangles after a 40 km/h wall and a rear knock. render/cars.js and
  render/cityLife.js wait for its files; rig/standIn.js reads them.
- **The luxury SUV** (rig/suvMesh.js `buildSuvMesh`, suv.rig.json `suv`; standing, never moved, drawn from it too over its
  hidden voxels as a shaped car is, FEAT-304: render/cars.js `drawnStanding`): vehicles/road/luxury-suv, 24.6k
  triangles in 47 meshes. Its four doors, bonnet and tailgate are pivots (`parts[id]`, turned by
  `poseSuvParts` from the rig's joints), the bumpers pieces; wheels a spin in a steer, the calliper on the
  steer. The rig gives its paint (tinted from the colour it was made in), its glass (its own per car, on the
  glass of every piece: cabin, door windows, tailgate's), the mirrors render/carMirrors.js replaces
  (`suv:mirror`), and `debris`: what comes off it (a door, the bonnet, the tailgate, a bumper, a headlight, a
  wheel and its calliper) is drawn from those pieces (render/objectFiles.js `pieceDebris`: the file's
  geometries centred on their middle); the plain car's bumpers and headlights too (car.rig.json `debris`, at
  the car's size). Its pieces are as finely divided as the loft was, so its dents (render/suvParts.js) work
  as on the builder's mesh. Its profile (`BODY`: the seats and the ragdoll's car fit by it) stays in code.
- **Standing too** (FEAT-304, render/cars.js `drawnStanding`, `carFileOf`): every vehicle of a scene is drawn from
  its file before it ever moved, its voxels hidden under it (F_HIDDEN, its owner's cells, shown again once it burns,
  most of it is gone or its mesh goes): the plain car (its shaped body), the SUV, the tank, the rocket truck, the
  motorcycle and the bicycle. The world takes their voxels up as their bodies on its first step (sim/cars.js
  `stepCars`), so before, a held world (the editor's stage modes, `view.paused`) drew armourRange's tank and rocket
  truck and motocross's parked bike as their voxels' boxes; stepped, the same mesh is drawn on its moving body.
- **Textures in a baked file**: objects/bakedObjects.js `o.looks` keeps each mesh's uv and the builder's own
  map (its DataTexture), `bakedTextures(B)` makes them PNGs (rows turned over: glTF's v runs down the image);
  the shared reader gives a region its `image` and the level its `uv`; render/objectFiles.js decodes the
  image once (`createImageBitmap`, not flipped) and puts it where the look says `'own'`. In node (scripts,
  tests) a .glb's images are left out of three.js' loader (models/meshTools.js); writeGlb keeps an image once
  when the same bytes come again.
- **The motorcycle and the bicycle** (rig/motorcycleMesh.js, motorcycle.rig.json `objects`):
  vehicles/two-wheel/motorcycle and vehicles/two-wheel/bicycle, their pieces (frame, steering, wheels,
  stand; the bicycle's cranks and pedals) placed at the builder's nodes (head, rake, steer, wheels, stand,
  cranks); each region's `look.bike` (roughness, metal, mud, clear coat, the lamp's light; `tint`: the
  bike's paint) laid into its vertices (`color`, `aPbr`, `aEmit`) for the one material every bike shares
  (rig/bikeKit.js `bikeMaterial`), the mud by height. Near and far are its levels 0–1 and 2.
- **The train** (render/railTrain.js): `TRAIN_OBJECTS` its parts' files: the car body
  (vehicles/rail/train-car-body), a cab end (vehicles/rail/train-cab: at the front as it is, at the back
  turned 180°), the pantograph (vehicles/rail/train-pantograph) and the door leaf (vehicles/rail/train-door,
  mirrored, scale ±1, for the other leaf and side; it slides). `carLayout(k, n)` says what each car has (a
  cab at either end, a pantograph, powered bogies); `buildCar` hides the body's pieces a cab or the
  pantograph stands in for (its gangway at that end, its roof units), places the parts and merges them per
  material (a table kept small; it is to move into the rig's `layout` with FEAT-206). The body's pieces named
  `… inside` throw no shadow; Doors shut hide while a door is open. vehicles/rail/train-car (a car alone)
  stays for the scenes that place one. Its looks are the railway's render/pbr.js materials: a file keeps
  such a look as `{ pbr, draw }` (render/pbr.js keeps `userData.pbrOpts`), render/objectFiles.js draws it
  with `pbr.material` (one per look, shared). `buildTrain` is null until its files are read (`trainFiles()`).
  See [The railway](rail.md).
- **The spaceship** (render/spaceship.js, a `spaceship` prop of library/models/spaceship.json): drawn from
  vehicles/air/spaceship over her voxels, which her model hides (still simulated: the air, the fire, a
  breach). Her file was made on her voxels (boxes exact, each snapped to the 0.2 m voxels her place makes of
  it, faces cut every 0.6 m), so the drawn floors and walls are where the simulated ones are. Each triangle
  knows the voxels just behind it; once one is gone or charred, the triangle is dropped and what is left of
  them shown (the hole, the char, what flies off in the draught). Her doors stay render/doors.js's; the
  propellant in its tank is not drawn. At another size, voxel or place she is drawn as her voxels (`drawn`
  in her model).
- **The drones**: the camp's quadcopters (render/campPower.js: vehicles/air/drone on each pad, its piece
  Light one material a camp switches with its power; merged per material); the operator's kit
  (operator/rig.js `DRONE_KIT`: vehicles/air/drone-fpv, its props its pivots, spun in flight;
  props/fpv-goggles; props/drone-controller), filled in once read.
- **The world's catapult** (render/catapult.js): vehicles/siege/catapult-arm made for a 4 m arm (`ARM_MADE`),
  its beam's points stretched from its foot to each catapult's cup and the cup moved to its end;
  vehicles/siege/catapult-bolt (in the cup, in the pile, carried: one tow material, lit with the shot);
  vehicles/siege/catapult-torch (its flame a glow, code).
- **The city traffic** (render/carBodies.js `carFamily`, `FAMILY_OBJECTS`): vehicles/road/city-sedan, -van
  and -bus, each piece (Paint, Glass, Detail) merged into one geometry with its vertex colours, instanced by
  render/cityLife.js over every car of the family (`familyBody` for a car under the dynamics); null until
  read (`carFamilies()`).
- **Normals**: a file's normals are split at its crease (objects/library.js `creaseOf`: its design's
  `crease`, else 35°). The objects above carry the crease that matches their builders' normals (61°; the
  goggles 75°), so round parts of few sides stay smooth and boxes flat.
- render/cars.js, render/vehicles.js, render/flights.js and render/helis.js wait for a vehicle's file before
  drawing it.
- **The check**: objects/fileObjects.js lists the objects whose files are their source;
  `scripts/codeObjects.mjs --check` checks them as files (objects/fileCheck.js: whole, its pieces' regions
  and its pivots' parts there, its levels, the index). (fileCheck warns about the car file's wheel pivots
  naming a `Wheels` region the file does not have.)
- The running gear built from a vehicle's pieces is in sim/vehicleGear.js.

### Their rams are their rig files' too

sim/vehicleForces.js: what a car presses on a wall it drives into (vehicle.rig.json: the `bumper` contact,
its face across the side it hit with from its bumper to its bonnet; the `ram` clip: 0.4 of ½ m v² into the
structure), the tank's at speed (tank.rig.json `hull`, 0.85) and its tracks' push through what gives
(`glacis`, the `crush` clip's 450 kN, its work × 0.85 broken out). Landed through `rigRam`
([Forces from a rig's animation](../physics/rig-forces.md#the-vehicles-rams)). test/vehicleForces.test.js
checks four scenes against test/fixtures/vehicleForcesGolden.json.

## Limits

- **On the engine**: contacts are matched by position (no persistent features); polyhedron–world contacts
  sample corners (an edge crossing a voxel edge is caught a substep late); capsule–polyhedron uses a line
  search (fine for these shapes, not exact).
- Boats and the helicopter are carried by their own models (velocity tracking); the HullBuoyancy /
  RotorForce force generators are unused by them. Jets (player/flight.js) are not bodies in the shared world.
- People are bodies only for the cars (near a moving car, this frame); a helicopter or a boat does not meet
  them.
- A helicopter's step costs ~1.5–2× its old model's (~0.2 ms more per simulated second: the carried body's
  bookkeeping); cars and boats are at or under 1.3×.
- A crushed car's core chassis keeps its full height (a car driving into it meets a 1.45 m box) and its
  hidden voxels are not flattened with its drawn body.
- A tank crushes a car by its rule (the roof against `CAR_ROOF` × the car's weight), not from contact
  forces, and does not crush another tank or a boat.
- Each kind keeps its own ground model (the core's springs, the SUV's wheels, the tracks, a bike's two
  wheels) over the one `env.ground`; the own models meet the core cars as boxes (no rolling over each other,
  no yaw from an off-centre hit beyond the box impulse's); a boat on land does not meet a car.
- The house on the armour range's 1 m grid is coarse (its 0.15 m slab is a 1 m step the tank rides up;
  timber breaks out as voxels, not splinters); the tank field (tankDuel) has no building.
- The exhaust's plume at a few frames a second is still a trail of soft sprites.

## History

[PLAN3 CY](../../plans/history/plan3-ca-cz.md#phase-cy--vibration-and-pressure-waves-the-ground-shaken-the-air-pushed-the-water-struck) ·
[PLAN3 DG](../../plans/history/plan3-da-dn.md#phase-dg--crews-and-groups-by-their-skills-ships-damaged-piece-by-piece) ·
[PLAN3 DV](../../plans/history/plan3-do-dz.md#phase-dv--one-engine-vehicles-crashes-and-debris) ·
[PLAN3 GX](../../plans/history/plan3-gr-hb.md#phase-gx--the-vehicles-and-aircraft-from-their-files-filesvehicles)
