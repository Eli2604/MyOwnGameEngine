# The people in a vehicle: getting in, seated, and a crash

How people (the AI's and you) get into and out of a vehicle round its body and by its rigged clips, how
they sit and hold the wheel, the cars' mirrors, and what a crash does: to the car (crush, parts torn off,
engine bay, wheels, glass) and to the people (injuries scored per body region, thrown out through the
windscreen as an articulated ragdoll).
Main files: `sim/occupants.js`, `sim/carDoors.js`, `sim/boarding.js`, `rig/rigParts.js`, `vehicles/core/boardClip.js`,
`operator/rig.js` (car clips), `render/enemies.js`, `sim/suvParts.js`, `sim/crashDeform.js`,
`sim/crashGlass.js`, `render/crashDamage.js`, `sim/injury.js`, `sim/bodyRagdoll.js`,
`sim/inspectVehicles.js`.

## The doors of a car's body (FEAT-260)

- **Rigged parts of the body** (`sim/carDoors.js`, its numbers in `public/examples/rigs/shaped-cars.rig.json`, each
  family's `doors`): a sedan's and a jeep's four doors, a van's and a truck's cab doors and a van's two sliding doors,
  laid on the family's lines at the car's size: the front doors hinged on a line of the shape (`front`: `archFront`
  behind the front wheel arch, `wsFoot` under the windscreen, plus `dx`), a rear door behind its front door
  (`after`, `gap`), each its `length` (or a `rear` line), `open` (rad at openness 1; a slide: m back), its `sill`
  and `top`; the outside `handle` by its rear edge under the belt, the `inside` handle; `reach` and `lean` (how far
  a man's hand goes to a handle, and leaning out to it). `carDoors(c)`, `seatDoor(c, seat)` (the door of a seat:
  its side, its span nearest the seat), `doorPoint(D, p, u)` (a point of the door where it is at openness u),
  `inDoor` (the body's skin that is the door: over its span, clear of the wheel arches), `standX` (where a man stands
  at its opening).
- **Drawn swinging** (`render/carShape.js`): the paint's triangles over each door are marked with its number
  (`aDoor`; their points shared with the body copied, so it comes away along its own edges) and turned on its hinge in
  the paint's shader (`uDoor`, `DOOR_GLSL`; its shadow too: the paint's depth material); the side glass over it is a
  mesh of its own on the door's pivot (`car:door:<id>`); a frosted side window's sheet goes with it
  (`render/carWinter.js`). `poseShapedDoors(m, c)` each frame from the sim's openness (`setDoor`: `c.doorOpen`); the
  plain car's front doors (`rig/vehicleMeshes.js`) on their file's pivots (`render/cars.js`).
- **The hand on the handle** (`sim/occupants.js doorHand`): the getting-in and -out clips (`parts.rig.json` car,
  SUV, van `getIn` / `getOut`) key `hand.outside` and `hand.inside` (how much his hand is on each, 0..1); while it
  is, `m.doorHand` is the handle where the door has swung it (outside: the hand on the hinge's side; inside: the hand
  by the door), weighed off as it swings past his reach; the figure's arm is put on it by IK, leaning out to it
  (`render/enemies.js doorIK`, operator/rig.js `setIKPose` with `reach`).
- **Step by step** (FEAT-328, `sim/carEntry.js`): at a shaped car's door the clips' phases put his hand on the
  handle (the door going where the hand takes it), a step into the opening, one leg over the sill, his hips onto the
  seat ducking under the frame, the other leg, the door pulled shut by the inside handle; out the same backwards. His
  hands, feet and hips are the figure's IK targets (`m.carIK`, `render/enemies.js carEntryIK`); see
  [the Rig's phases](../editor/rig.md#into-a-car-step-by-step-feat-328).
- **One get-in and get-out for all** (`carRunOpts(c, seat)`: the seat's door and where to stand, into `sim/boarding.js
  startRun`, and `samplePartClip`'s `door`): the AI's (`stepBoarding`, `stepAlighting`, `exitSequence`), the
  squads' (`ai/vehicles.js boardingRun`), yours (`vehicles/core/boardClip.js PlayerBoard.forCar`) and the films'
  (`cinema/worldActions.js` disembark). While a clip plays, `sim/cars.js placeAboard` leaves his clip be (the door
  pulled shut seated, not `carDrive`).
- **The freezing morning's driver** (`?scenario=winterMorning`): to start the engine he gets in by the door (the clip,
  not seated as the car's driver: that would drive it off), turns the key (`KEY`: the engine, the heater, the rear
  window) and gets out by it again; then clears the glass, then gets in and drives.
- Tests: `test/carDoors.test.js` (the rig file's doors and handles; drawn: no triangle across a door's edge, the
  shader's turn the sim's, the glass with it; a man in by the door, his hand on the handle, seated at the seat point,
  the door shut; out by it; the winterMorning driver).

## Getting in and sitting

- **Getting out** (`sim/occupants.js exitSequence`; clip `operator/rig.js carExit`): seated, his left hand
  to the inside handle and the door pushed open (`ALIGHT.open` 0.6 s, his weight off the seat at its end),
  the legs swung out, a duck under the frame and up onto his feet beside the door, turned out of the car
  (`out` 1.1 s), then turned back and the door pushed shut (`close` 0.7 s); an `alighted` event. A squad
  arriving by car (`ai/squadVehicle.js` arrive) gets out so when the car is stopped.
- **Getting in** (`sim/occupants.js boardSequence`): a crew set to walk in (the vehicle's `crewBoard`:
  `'walk in'`) walk up to the doors of their seats **round the car, not through it** (`aroundCar`: from the
  far side or past an end, by its corners, 0.6 m clear, to the door's side). At the door each reaches for
  the handle and pulls the door open (the SUV's door swings on its hinge; a shaped car's door is a part of its body,
  `c.doorOpen`: see above), turns, **ducks** at the door frame (the first `SIT_DUCK` = 0.3 of the sit:
  `operator/rig.js carEnterPose`), goes in under it and down onto the seat, then pulls the door shut
  (`carDoorClose`). Then he is in it (`sim/cars.js boardCar`) and the driver drives off (its route, its
  orders). Phase lengths: `BOARD` (reach 0.5 s, open 0.55, sit 1.1, close 0.8).
- **Seated** (`operator/rig.js carClipPose`): hips low on the cushion, knees up a little (clear under the
  wheel), feet forward on the footwell floor, back against the seat back (`RECLINE` 0.3 rad, the head
  brought forward again to look level). The driver (`carDrive`) holds the steering wheel where it is drawn
  (`CAR_WHEEL`: its centre, rim and column tilt in the figure's space; `render/cars.js` draws it at the same
  place), both hands on the rim at the wheel's angle, hand over hand past ±`WHEEL_HOLD`; a passenger
  (`carSit`) has his hands on his thighs and looks about. In the plain car (`sim/carPhysics.js DASH`, src/files/rules/carCabin.json) the
  dashboard is a shelf under the windscreen with the footwell open under it and the front seats 0.85 m back
  from the firewall: knees under the dash, toes short of the firewall. The cushion's top (`carSeats`) is
  0.48 m in a car (its 1.45 m roof), 0.6 m in the SUV (its floor along the sills at 0.36 m); the figure's
  feet go `SEAT_DROP` = 0.45 m below it. A van's and a truck's front seats are in the cab (sim/carShape.js
  `cabSeat`: `CAB_SEAT.behindWindscreen` 0.34 m behind the windscreen's foot less the seat's depth, the cushion
  `CAB_SEAT.underBelt` 0.47 m under the belt line), so the driver shows through its windscreen and side window
  (FEAT-242); a car's are where they were.
- **Drawn seated whatever AI he is under** (`render/enemies.js carSeated`): a man in a car's seat whose
  clip is a car clip is drawn with that clip at its phase, turned with the car (yaw, pitch and roll), not
  with his AI state's clip.
- Tests: `test/carSeat.test.js` (in every seat of the car and the SUV his crown, shoulders and knees inside
  the cabin, ankles on its floor; hands on the drawn wheel, straight and turned; getting in to every seat
  from either side round the car, ducking, the head never through the roof; drawn with the car clip),
  `test/occupants.test.js`.

## Getting in and out by the rigged clips

- **One clip for a person and a part together** (`rig/rigParts.js`, `sim/boarding.js startRun` /
  `stepRun`): a vehicle kind's getting-in and getting-out clips, the same the Rig shows and edits
  ([editor-and-tools.md](../editor/vehicle-parts.md)):
  the door's (hatch's, step's) openness keyed over time, the person's place on a line from his stand outside
  the seat's door to the seat (in, up for a climb, his turn), his figure's clips, and sound cues (the latch,
  the creak, his steps, the slam, a tank's engine). The seat logic stays the vehicle's: the run calls its
  `onSeat` at the clip's seat time (`sim/cars.js boardCar`, `leaveCar`).
- **Cars and SUVs** (`sim/occupants.js`): after the walk round the car, `stepBoarding` and `stepAlighting`
  play `car.getIn` / `car.getOut` (the door by `setDoor`, `DOOR_OPEN` 1.15 rad at openness 1); the phases
  (`reach`, `open`, `sit`, `close`; `open`, `out`, `close`) are the clip's named stretches, timed by `BOARD`
  and `ALIGHT`.
- **Squads mounting up** (`ai/squadVehicle.js`, `ai/vehicles.js boardingRun`): at the door each man plays
  his vehicle's clip (a car's, an SUV's, a van's, a tank's hatch, a boat's gunwale step, a helicopter's
  skid and sliding door: each adapter's `rigKind` and `setPart`) and is seated (`V.board`) at its end. A
  vehicle with no clip: he crouches a second and is put in his seat.
- **You** (`vehicles/core/boardClip.js PlayerBoard`): E at a car, a landed helicopter or a boat plays its getting-in
  clip from your eyes (the door opened, in, seated, shut), then you are at the wheel, the controls or the
  oars (`main.js boardCarNow`, `boardHeliNow`, `boardBoatNow`; a saved game puts you back in at once).
- **Their parts in the world**: a car's doors as `sim/suvParts.js` has them; a helicopter's sliding doors
  through `doorsWant`; the rest in the vehicle's `rigOpen` (by part id, 0..1).
- Tests: `test/occupants.test.js`, `test/carSeat.test.js`, `test/rigParts.test.js`,
  `test/rigBoardAI.test.js`, `test/soundtrack.test.js`.

## The mirrors

Every car, SUV, van, truck and bus has its door mirrors and (but a truck) the inside one, placed by its
body, aimed for the driver's eyes, adjustable and folding, broken by rounds, blows, bodies, other cars and
crashes (cracked, burst into shards you can pick up, snapped off to hang on the cable, torn off to fall);
their glass is one of the reflecting surfaces drawn by distance (`sim/carMirrors.js`). Driving: **V** the
driver's seat, **Z / X / C** a glance at the left, right and inside mirror, **I J K L** adjust it, **M**
folds them; **F** strikes one on foot. See
[performance-and-rendering.md](../rendering/reflections-and-mirrors.md).

## A crash, and what it does to the car

- **Seen** (`sim/occupants.js crashWatch`, every step for every car): the vehicle's speed along itself over
  the last 0.4 s; a drop of more than `CRASH_DV` = 4 m/s in that time starts a crash (a hard stop loses at
  most ~3.2). Its **Δv is the whole pulse's**: from the fastest speed of the 0.15 s before it to where the
  drop ends (the slowest, or bounced back), not the first frame of it. An event `crash` (its Δv) goes into
  `world.events`. A car **put** somewhere (a film's jump, a reset) whose move in a step is far past what its
  own speed carries it (`TELEPORT`: speed + 25 m/s, + 1 m) is no speed: the watch starts over there. Nor is
  a drop the car's own (physics) speed does not share (a stalled frame while a place loads).
- **Held air**: a wreck's steam and smoke and a running engine's exhaust go into the air only while it
  moves: in a place a film holds (`sim.thermoHold`) nothing would carry them off. Held, the exhaust is
  stepped for its look only (its puffs: `render/carWinter.js`).
- **What the car takes** (`sim/suvParts.js crashDamage`: any car, the SUV, a truck, a tank; a lighter
  knock on one of the SUV's parts is its `suvImpact`), by the Δv (a tank's over its armour, 8×); a new
  crash cannot start within 1 s of the last:
  - **the crush** (`sim/crashDeform.js recordCrush`): the crumple zone pushed in ~4 cm per m/s
    (`CRUSH_PER_DV`), front (`c.wreck.crush`) or rear (`crushRear`) as it was hit, a second crash adding
    to the first as energies do (√Σd², at most a quarter of the car's length), each blow kept in
    `c.wreck.hits` (where, how hard);
  - **what comes off** (`tearOff`; not a bike's or a tank's): the headlight on the side hit from 6 m/s,
    both from 9.5, the bumper from 8, the SUV's mirror from 10 and its bonnet from 16. Each flies on as a
    body of its own (`world.carParts`, event `carPartOff`), the car lighter by it;
  - **the engine bay**: from 6 m/s frontal the radiator is holed (the coolant runs out: steam over the
    bonnet, the engine runs hot and seizes in a minute or two) and the airbags fire (not a bike's or a
    tank's); from 9 m/s frontal the **engine** is pushed off its mounts and the fuel pump cut (it dies and
    will not start: `c.dead`, smoke from the bay; the AI at the wheel gives up its route); coolant (7 l) and
    oil (3 l) spread in puddles under it (`stepLeak`, at most six);
  - **the wheel** at the corner it hit (the more off-centre the worse) **bent** from 4.5 (it pulls to that
    side, ≤ 16 m/s) or **broken** from 9.5 (the rim on the ground: it drags and pulls hard, ≤ 5 m/s; the
    SUV's tyre flat). A lighter hit leaves it drivable but hurt: a top speed (36 − 2·Δv m/s, at least 6), a
    pull, a drag (`sim/cars.js wreckInput`, on whoever drives: an AI's controls or yours). Event
    `carDamage` says what went;
  - **the glass** (`sim/crashGlass.js`): the windscreen is laminated. A head that hits it in a frontal crash
    from 5 m/s (someone unbelted in a front seat) **crazes** it (`burst`: a star where the head struck);
    from 9 m/s it is **shattered** (140 crumbs fly); a body going through tears a hole of ~0.34 m
    (`windscreenThrough`, 260 crumbs more). The side windows are tempered and go into cubes (900 a pane):
    the front one on the side hit from 8 m/s frontal, both from 11; the front and rear on the side of a
    side impact from 4. Each break makes a shatter's sound.
- **Drawn** (`render/cars.js` with `render/crashDamage.js`, once per crash, not every frame): the body's
  mesh crushed as the sim has it (`deformBody`: the front pushed back and flattened onto what it hit, the
  metal folded, the bonnet tented, the wings bowed out, the grille dished in; past 0.28 m the A-pillars'
  feet pushed back); the parts torn off hidden; a crazed windscreen (`crazeWindscreen`) or a shattered one,
  a spider's web from where it was hit with petals and a hole where a body went through (`shatterScreen`);
  a broken side window gone from its frame; the airbags (full in 30 ms, limp over half a second); a bent or
  broken wheel toed in or out and the body sagging onto a dropped corner; the puddles; the steam or smoke
  over the bay.
- **On the driving HUD** (`player/carDrive.js`): the engine dead and why, a wheel bent ("pulls") or broken
  ("dragging"), the radiator holed, the top speed left.

## The people in a crash

- **Everyone** in it feels the jolt (its g from the Δv). Injuries are scored per body region on the AIS
  scale and summed as an ISS (`sim/injury.js`): dead with any AIS 6 or an ISS of 50 or more; critical with
  an AIS 5 or an ISS of 25 or more; serious with an AIS of 3 or more or an ISS of 9 or more; his health
  follows the ISS. An event `injured` or `killed`; the inspector (`sim/inspectVehicles.js describePerson`)
  lists his injuries, the ISS and his state.
- **Belted** (the vehicle's `belts`, on by default, or the man's own `belted`): held by the belt
  (`beltInjuries`): an airbag's grazes from 6 m/s, whiplash from 7, a belt bruise from 9, the sternum from
  11 and ribs from 14 (14 and 17 with the airbags), a concussion from 13 without them.
- **Unbelted**: into the wheel, the dash, the seat in front (`dashInjuries`: the thighs at the Δv, the chest
  and the head at most of it, softened by an airbag), and in a frontal one from `EJECT_DV` = 7 m/s
  (25 km/h) **out through the windscreen** (not a tank's crew: a hull, no windscreen). His body is then an
  **articulated ragdoll** in the sim (`sim/bodyRagdoll.js throwBody`: the rig's own bones, 80 kg, in a
  physics world of the sim's, the car's cabin a kinematic hull shaped by its crush). It starts doubled over
  at the cowl in line with where his head breaks the glass (the hole torn, `windscreenThrough`), each part
  keeping most of the Δv relative to the car (0.7 of it for a shin, 0.97 for a forearm), thrown up a little
  (1.5 + 0.12·Δv m/s) and tumbling forward. Every blow on the way (the glass, the bonnet, the wall, the
  ground) is scored on the part it lands on by its speed or force (`sim/injury.js blow`: the head from
  3 m/s, the neck, the chest, the pelvis, the femurs, the shins, the arms; softened by what it hits: glass,
  steel, an airbag), and sliding faster than 3 m/s grazes. At rest he lies dead, or critical (stirring now
  and then), or gets up after 6 s. An event `ejected`.
- **Drawn where the sim has him** (`render/enemies.js`): the sculpted figure posed from his body's bones
  (`m.body.bones`: `operator/ragdoll.js simBones` → `applyBones`, blended in over 0.1 s); a stand-in
  (before the figures have loaded) from the same bones (`posePlain`), and the far crowd's figure turned
  with his torso (`render/crowdFigures.js`). The same stand-ins sit in a car's seats in its clip's pose
  (`carRest`) and on a chair, sofa or bed body (`restPose`, the hips 0.47 m over the floor), as the full
  figures do.
- **On the test track** (`?scenario=suvTrack`) the SUV's driver walks up and gets in unbelted: at the ram
  into the wall (at ~15 of the 16 m/s its waypoint asks: a driver going straight at it, `ai/carDriver.js
  direct`, does not ease off for the line he takes in) he goes through the windscreen and the engine dies.
- Tests: `test/carCrash.test.js` (the SUV track's ram; light bumps; belted; harm by Δv),
  `test/crashDamage.test.js` (crush depth, repeated and offset crashes, parts off, glass, drawn once),
  `test/bodyRagdoll.test.js` (the ragdoll is the rig's, thrown and at rest within joint limits, injury
  thresholds, out through the hole), `test/carSeat.test.js`, `test/seatPose.test.js` (stand-ins in seats,
  on a sofa, on a bed), `test/occupants.test.js` (the SUV built with the editor's params, `mass` 0).

## Riding an animal as a vehicle (FEAT-480)

A group can ride animals as its vehicle: an elephant carrying a mahout on its neck and six riders on the benches of
its howdah, or saddled horses a rider each. The riders sit on the seats of the animal's tack (the howdah's anchors on
its bones), seated in the passenger clip (`carSit`, as in a car) or astride (the mahout, as a horse's rider), and move
with its gait; the group's route and formation drive the animals as they drive a crew's vehicle. See
[an animal as a group's vehicle](../creatures/land-animals.md#an-animal-as-a-groups-vehicle-the-elephants-howdah-feat-480)
and the [Groups editor](../editor/groups.md#a-group).

## Limits

- Collisions treat a car's body as a box; hitting the player gives a fixed hit (see
  [cars.md](cars.md#limits)).
- People are bodies only for the cars (near a moving car, this frame); a helicopter or a boat does not meet
  them ([vehicle-physics.md](vehicle-physics.md)).

## History

[PLAN3 W](../../plans/history/plan3-m-az.md#phase-w--the-people-in-a-vehicle-getting-in-and-a-crash),
[AI](../../plans/history/plan3-m-az.md#phase-ai--crashes-and-the-seated-driver),
[AO](../../plans/history/plan3-m-az.md#phase-ao--crash-damage-and-the-body),
[DA](../../plans/history/plan3-da-dn.md#phase-da--rigged-vehicles-and-doors-getting-in-and-out-by-a-clip-a-clips-soundtrack),
[EQ](../../plans/history/plan3-eo-ez.md#phase-eq--the-cars-mirrors-and-reflections-by-distance)
