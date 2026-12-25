# Forces from a rig's animation

Where an animation pushes on something, the rig file says so and the physics takes it from there: no creature
or machine codes its own push. A rig's contacts and force tracks are compiled once and sampled per step; the
results land through shared paths (a ram through a structure, a blow through the anatomy, a push on a free
body, a motor against its load, a tear in a sheet). The same rig files carry the flyers' lift, in the world as on
the Rig.

Main files: src/sim/rigForces.js, sim/rigForceSinks.js, sim/rigRam.js, sim/flightEnv.js, sim/flyerLift.js,
sim/vehicleForces.js, rig/rigForcesBench.js, rig/flyerEnv.js, ai/martialArts.js; the rig files in
public/examples/rigs/.

## Contacts and force tracks in the rig file

A rig in a rig file (`fireSim.rigEvents` v1, rig/rigFiles.js) has two tables beside its joints and clips:

```jsonc
"contacts": {
  "fist":   { "bone": "handR", "limb": "hand", "shape": "sphere", "size": [0.05], "mass": 3, "material": "flesh" },
  "sucker": { "bone": "arm3", "u": 0.8, "shape": "disc", "size": [0.15, 0.02], "mu": 1.2 },
  "chest":  { "bone": "chest", "shape": "box", "size": [1.5, 1.7, 0], "at": [0, 0.35, 0], "min": [0, 0, 1.2], "scale": "k" }
},
"forces": {
  "shove":  { "length": 0.8, "tracks": [{ "contact": "fist", "kind": "push", "dir": [0, 0.1, 1], "keys": [[0, 0], [0.15, 600], [0.6, 600], [0.8, 0]] }] },
  "sideKick": { "length": 0.7, "tracks": [{ "contact": "foot", "kind": "strike", "dir": [0, 0, 1], "keys": [[0.32, 7]] }] },
  "charge": { "length": 9, "tracks": [{ "contact": "chest", "kind": "ram", "mass": 3000, "share": 0.55 }] },
  "lift":   { "length": 4, "tracks": [{ "joint": "hoist", "kind": "motor", "maxTorque": 4e5, "arm": 0.5, "keys": [[0, 0.3]] },
                                       { "contact": "spreader", "kind": "push", "by": "hoist" }] }
}
```

- **A contact** is on a bone (or a hit zone, or a joint; `u` along a chain: a tail's part, an arm's sucker), at
  an offset, with a **shape** (box [w, h, d], sphere [r], disc [r, thick], capsule [r, length], patch [w, l])
  and an **area** (m², else its shape's face: `shapeArea`), the **mass** behind a strike, its friction `mu` (a
  grip's, a tyre's), what it is made of; `scale: 'k'` scales it with the rig (sizes × k, area × k², mass × k³);
  `min` / `minVoxels` are the least patch it presses on a structure. Other fields (a `limb`, a `note`) are
  kept.
- **A force track** of a clip is keyed over time:
  - `push`, `pull`, `grip`: keys t:N, its `dir` in the rig's frame, `from`/`to`;
  - `strike`: keys t:m/s (the moment it lands and its speed): its impulse m v, its energy ½ m v², its peak force
    m v over the contact time (10 ms by default);
  - `ram`: the rig's own body at its speed (`mass` × k³, `share` of ½ m v² into what it meets);
  - `motor`: a joint driven at keyed rad/s with its `maxTorque` at its `arm` (`mass`, `inertia`, `body`,
    `swing`, `time`: a swung part's energy);
  - a push `by` a motor (a part it swings: its torque at the part's lever).

## The engine (sim/rigForces.js)

Pure: no world, no three.js, nothing made in the step; 2.6 µs a step for a 24-track clip, 0.1 µs a track
(test/rigForces.test.js).

| Call | Does |
|---|---|
| `compileRigForces(rig, { k })` | the tables made ready once (typed keys, each contact at k: `C` { area, width, height, depth, r, mass }); → R |
| `sampleRigForces(R, clip, t0, t1)` | the tracks at t1 (strikes landing in (t0, t1]) into `R.samples`: { kind, contact, value, F, J, E, area, **pressure = F / area**, dir }; → n |
| `stepRigForces(R, clip, t0, t1, world)` | the loop: `world.pose(S, pos, dir)` places each contact, `world.touch(S, pos, dir)` finds what it meets, `world.apply(S, hit)` answers it; `R.stats` its cost |
| `answerBody(F, { mass, mu }, out)` | the other body by its mass and friction: `held` (within μ N), `slid` (a = (F − μN)/m), `lifted` (F up over its weight) |
| `answerSolid(pressure, cls)` | breaks in or holds: the pressure against the stuff's crushing strength (`CRUSH`, Pa, by ballistic class) |
| `contactRim(c, k)`, `answerSheet(F, rim, strength)` | the rim a contact presses round on a sheet (a ball's or a disc's circle, a box's face round); a sheet torn or not: F / rim (N/m) against its strength (N/m) |
| `answerMotor(track, loadTorque, ω, out)` | driven at its speed, or **stalled** by a load over its maximum torque |
| `strikeOutcome(sample, cls, d, n, { layer })` | a strike through the one impact model, sim/ballistics.js `resolveImpact` (glances, embeds `depth` in, goes through) |
| `rigRamEnergy(track, v, k, massK)`, `motorEnergy(track, rigKg, L, ω, k)`, `motorSpeed(track, k)` | a ram's and a swung part's energy |
| `contactAt(c, k)`, `contactFace(c, k, h, into, o)` | a contact at scale k; its face on a structure (no less than its least patch, as deep as it goes in) |
| `rigTrack(R, clip, { kind, contact, joint })`, `rigContact(R, id)`, `sampleText(S)` | lookups and the readout |
| `normalizeRigForces(rig)` | a rig's tables checked (a track on a missing contact throws with the reason) |

### Where they land (sim/rigForceSinks.js)

- `rigRam(sim, contact, k, q, dir, E, { into, speed, width, height, skip })` (sim/rigRam.js, re-exported here;
  it imports only sim/crush.js, so sim/cars.js and sim/tankCrush.js land through it without an import cycle
  through sim/flung.js; `skip`: the voxels left whole, a vehicle's own): one sim/crush.js `ramStructure` over
  the contact's face (the voxels broken out nearest first by their work, the rest cracked, the debris, dust and
  load check: [One vehicle physics path](../vehicles/vehicle-physics.md#the-shared-path) and
  [Destruction](destruction.md)).
- `rigBlow(sim, man, contact, { part, v, at, name })`: a blow through the anatomy (sim/flung.js `flungHit`) by
  the contact's mass.
- A grip or a push on a free body: `answerBody` with its mass and friction, its acceleration given to that
  body's own integrator (a rigid body's impulse, a ship's hull, a soft body's points).
- `rigTear(N, contact, F, pos, { k })`: a contact pressing on a sheet, any sim/lines.js net: a cloth, a sail's net
  (vehicles/ship/sails.js `sailNet`; then `readTorn`), a soft body's skin. Its line load F / rim on the threads
  under it (within its rim's radius and half their length of `pos`; else the nearest within a cell) against the
  sheet's strength (`sheetStrength`: its cloth's `strength`, a skin's `tear`, wet or dry by `wetStrength`), each
  thread's left (`strengthLeft`: damage, heat, the net's weakness) and toughness (a seam, a hem, a bolt rope: never).
  The ones over it part as `'load'` (`part`: the rip runs, a balloon bursts, a water bed is holed; a sail's tear
  runs on by its own `tearFront`). → { q, strength, over, parted, held }. A man's shove (600 N on his fist: 1.9 kN/m)
  holds on a cotton sheet and bursts a balloon; his side kick (5.6 kN on his foot's sole: 8 kN/m) tears cotton,
  not canvas or sailcloth. test/rigTear.test.js.
- `rigTearAt(world, contact, F, pos, { k, reach })`: the same on whatever sheet of `world.lines` is at `pos` (a
  hanging cloth, laundry, a curtain, a balloon's or a water bed's skin: a net with a point within the contact's
  radius and `reach`, 0.15 m). → the threads parted.
- `rigPress(sim, contact, k, q, dir, F, o)`: the same rule on a sheet of what is built (plasterboard, a 2 cm plaster
  partition, a board: a voxel thinner than its cell): F over the contact's face rim against its line strength
  σt · t; over it, the face's patch punched out with its pieces and dust (sim/crush.js `pressSheet`). A curtain and a
  plaster sheet of the same line strength fail under the same push ([the one failure rule](destruction.md#one-failure-rule-sheets-and-voxels-simfailurejs)).

## On it now

- **The dragon's walls** (ai/dragonWalls.js reads public/examples/rigs/dragon.rig.json): the `chest` contact
  and the `charge` ram, the `belly` and the `slam`, the tail's six parts swung by the `sweep` motor, the kg
  behind a blow on a man.
- **Close combat's strikes and kicks** (sim/closeCombat.js `landClose`): each blow landed by its limb's contact
  in human.rig.json (the human figure's file, with his attach points): fist 3 kg, foot 8 kg, body 5 kg.
- **The martial arts' moments and speeds** are the file's strike clips, read by the AI (ai/martialArts.js): a
  struck move's (a kick, a strike, a sweep with a limb) `dur` is its clip's length, `hit` its strike track's first
  key, `hits` its keys (the chain punches), `v` the key's speed; close combat's struck disarms and kicks
  (`wristLock`, `forearmStrike`, `kickDisarm`, `pushKick`, `stomp`) take their `dur` and `hit` the same way. No
  number of them is in code: each is a getter (`rigTimed`, `clipTiming`) read when first asked for, since the rig
  files load after ai/closeCombat.js spreads the table; a file edited on the Rig and kept in the browser is read
  again (`humanTimings`), a kept copy without a clip falls back to the shipped one's, a move with no clip says so.
  test/martialTimings.test.js, test/rigForces.test.js.
- **The kraken's grip** (sim/kraken.js reads public/examples/rigs/kraken.rig.json): the `sucker` contact's pull
  in the `grip`, `gripMast` and `drag` clips, each a spring of the track's `stiffness` and `damping` on the
  arm's stretch to the track's cap, landed on her hull's own integrator; the `bulk` contact's push in `crush`
  (rising over 5 s) and `dragLean`, her impulse at her near rail; the `squeeze` contact's strike in `crush`,
  ½ m v² into her hull through shipDamage.hullStruck with the contact's area for its hole, `every` s give or
  take its `jitter`. test/krakenForces.test.js against test/fixtures/krakenForcesGolden.json: the forces
  exactly, and the scenes step for step, each on a seeded stream (sim/rng.js `seedRandom(1)`; `simRandom()` is
  otherwise seeded from Math.random as its module loads).
- **Sails, cloth and skins torn in the world** (FEAT-201, WP-TEAR; src/vehicles/ship/sails.js, each through
  `tearSailAt`: `rigTear` on the sail's net, made if it has none, its load over the sail's own cloth (`sail.sewn`,
  an old sail's `s.strength`), what parted read as its `torn`, `s.tears` and `s.tornBy` kept):
  - *A gale.* `sailClothLoad(s, A, gust)`: the sail's pressure (its panel's force over its area) at the gust's
    peak (the weather's, sim/wind.js `gustAt`, given by the world as `env.gust`), held by its belly's curve (the
    hoop load p·R, R the radius of a cloth cut `sail.fullness` fuller than its shorter span as spread now), ×
    `sail.gustPeak` (4.5, frigate.rig.json: its snap as it fills). Over its sound cloth's strength (sailcloth
    30 kN/m × `sail.sewn` 1.2) the threads at its middle part ('gale'); from there it runs on by its tear fronts
    near the eye (to its bolt ropes; blown out), by src/vehicles/ship/parts.js's splitting far off. Held on her beam,
    gusting 15 %: in 12 and 16 m/s (at 2 m over the sea) the main topsail's cloth bears 15 and 26 kN/m and holds; in
    21 m/s (the storm scene's) 43 kN/m: her fore and main topsails, main topgallant and spanker split. Reefed to
    half, the main topsail's shorter span bears 22 kN/m and holds; furled, nothing. A Frigate stepped with no
    `gust` (a test's, a bare ship's) has no gale's split.
  - *Shot.* src/vehicles/ship/damage.js `rigStruck(sim, F, a, b, ball)`: the ball's contact through the sail
    nearest its way, where it goes through its cloth (else its nearest point within a cell): round shot a sphere
    of its calibre, chain or bar shot (`ball.kind 'chain'`: a ship laid for his rig fires it,
    src/ai/commanders/battle.js) `sail.chainShot` (a capsule 1.6 m across); its force m·v² over its width.
    The hit's share of the sail is as before: what the contact parted, the rest split along its cloths.
  - *Rams.* `sparThroughSails(from, to, F)`: her bowsprit and jib boom (spheres of their ends' radius) driven
    into his sails as she rams him, with the ram's impulse over `sail.ramT` (0.2 s), and, fouled and grinding
    hard (the stem's link over half its most), once a second with its pull (src/ai/commanders/naval.js).
  - *The kraken.* An arm hauling on her (its pull `a.T`) through her canvas (`limbOnSails`, given to
    sim/kraken.js as `PREY.limbOnSails`): its points over her deck within a cell of a sail set, its `sucker`
    contact at its scale pressed with the pull, four times a second; the event `sailTorn`. Its suckers alone
    (50 kN) hold on sailcloth; its haul (hundreds of kN) tears it.
  - *A missed blow* (sim/closeCombat.js `landClose`): a strike or a kick that misses goes on 0.8 m in front of
    him into whatever hangs there (`rigTearAt`), its contact's m·v over its contact time: a kick tears a cotton
    sheet, a punch bursts a balloon.
  - The torn shows where it is: a net drawn by render/hangingCloth.js shows its parted cells, the far mesh its
    `torn`; she drives less by it (`s.torn`, `s.rent`); it is saved and loaded with her (sim/snapshot.js: the
    sail's fields and its net's threads). test/sailTearWorld.test.js.
- test/fixtures/rigForcesGolden.json holds the reference results in the dragon and combat scenes (a charge
  through a garden wall and one stopped by concrete, a sweep with two men, three slams, 18 strikes and kicks:
  what broke, the cracks, the dragon's hurt, the men's injuries with their kN), and the test compares.

### The vehicles' rams

sim/vehicleForces.js: vehicle.rig.json's `bumper` contact and `ram` clip for a car driving into a wall
(sim/cars.js `rammed`); tank.rig.json's `hull` and `ram`, and its `glacis` and `crush` clip, its tracks'
450 kN push through what gives (sim/tankCrush.js). Each gives the share of its energy into the structure and
the face it presses with, landed through `rigRam` with the vehicles' own voxels skipped.
test/fixtures/vehicleForcesGolden.json (recorded by test/vehicleForcesGolden.mjs) holds the reference rams in
four scenes; test/vehicleForces.test.js compares. See
[Vehicle physics](../vehicles/vehicle-physics.md#their-rams-are-their-rig-files-too).

### The flyers' lift

A `lift` track (keys t:N, its `dir` up) on a wing's or a rotor's contact, in a clip played by the flyer's own
beat's phase (its time 0..1 one wingbeat or one turn of the rotor), and a `flight` block beside the tables
saying how it flies: `mass` (kg at k = 1, × k³; the helicopter's its own load's), `area` (m² the wind takes,
× k²) and `cd`, `liftMax` (the most lift, × its weight), `holdsWind` (m/s of wind it still holds its line
against) or `authority` (m/s², how hard its flight turns it back), `stand` (m, × k: its point's height
standing) and `mu` (its feet's or skids' friction). Rig files: dragon.rig.json (each wing 11.5 m², a wingbeat
0.6 → 1.9 → 0.25 × its half-weight), phoenix.rig.json (its wings, the same beat), heli.rig.json (`heli`: the
rotor's disc, 4 blades a 3 % ripple). sim/flightEnv.js plays them (pure):

| Call | Does |
|---|---|
| `flightSpec(rig, { k, mass })` | the `flight` block and its clip made ready (the beat's mean lift; `kq` = ½ ρ Cd A / m; its authority) |
| `liftShare(F, phase, beat)` | its lift now over the beat's mean (1 gliding) |
| `flightAir(env)` | the air of a Rig environment: `rho` and `lift`, 1 in the air and 0 in space only (a flyer's lift is its flight model's: the environment's buoyancy does not act on it) |
| `stepFlightEnv(F, S, E, dt)` | one step of the environment's drift on it: its lift against gravity (at most `liftMax` × ρ × lift × its power: more and it sinks, the beat's pulse bobs it), the wind (½ ρ Cd A \|u − v\| (u − v), with its gusts), the steady force, a tow, the drag; its flight answering within its authority; on the ground its friction; no stage edge holds it → `S.dp`, `S.out` { state: holds, blown, sinks, down, stands, slides; need, most, lift } |
| `sampleLift(F, phase, scale)`, `flightText(out)` | the clip's samples (View › Forces' arrows), the readout |

The Rig's bench moves the dragon, the phoenix and the helicopter by it in their own simulations
(rig/flyerEnv.js: their point, ground, beat's phase and power; `move(dp)`; their own code flies on from
there). Its mass is only its rig file's: `flight.mass` × k³ (the dragon
3000 kg × k³), or its own (the helicopter's load, ai/helicopter.js `heliMass`); the workbench target's `mass` reads
the same, so the hits, the weight and the wind all use one figure. Blown, pushed or towed off, the stage's camera
follows it ([the Rig](../editor/rig.md), rig/flyerEnv.js `chaseFlyer`). test/flightEnv.test.js.

**In the world** (sim/flyerLift.js `stepFlyerLift`, each step after the dragons', the phoenixes' and the
helicopters' own): the world's dragons, phoenixes and helicopters in the same physics, through the same adapters
(rig/flyerEnv.js, the world's ground under each): their lift by their rig file's clip at their beat's phase, the
world's wind where each is (sim/wind.js `windAt`, with its gusts: the weather's, the air's own), their flight
answering within its authority; on the ground their friction. A breeze they hold their line against; past
`holdsWind` (the dragon 20 m/s, the helicopter 21) a storm blows them off downwind, their own code flying on from
there. One dead, falling, in ashes or crashed is its own physics'. `w.flyerLift = false` leaves them to their code;
`flyerState(o)` reads one's state. test/flyerLift.test.js.

### The terminal's hoists

cranes.rig.json's `stsCrane` has the clips `hoistEmpty` (2.2 m/s) and `hoistLoaded` (1.2 m/s), the
`straddleCarrier` `hoist` (0.45 m/s): a motor track on the hoist joint each (its drum's arm 0.5 m, keyed
rad/s, maxTorque 368 kN·m: 65 t under the spreader; 221 kN·m: 40 t), the spreader's mass the machine's
`spreaderKg`. world/transport/port/terminal.js `hoistSpeed` asks `answerMotor` with the box's `kg` (4 to 28 t, `boxKg`) and
the spreader's weight at the arm going up: a box over it is held under the hook (a `hoistStalled` event);
lowering is free. test/terminalLifts.test.js runs an hour of the terminal against
test/fixtures/terminalLiftsGolden.json (recorded by test/terminalLiftsGolden.mjs) and stalls 80 t boxes.

## Moving a case onto it

Record the old code's results first (test/rigForcesGolden.mjs shows how), put its contacts and a clip in its
rig file, compile once at load (`compileRigForces`, falling back to the built-in file when a kept copy lacks
them), replace the hand-coded numbers with the track's (`rigTrack`) and the contact's (`contactAt`), and land
them through `rigRam` / `rigBlow` / `answerBody` / `answerMotor`.

## In the Rig workbench

Hit it › **Forces** plays a clip against a test object (a 50 kg crate, a 24 t container, a man, a brick wall,
a steel plate; a sail, a cotton sheet, a balloon: torn or not by `answerSheet`, their strength their cloth's or
skin's: rig/rigForcesBench.js): an arrow per force at its contact (as long as the log of the force,
green → red by its pressure), the object moved by its answer, each force, its pressure and what the object did
read out; the contacts and the clip's tracks are edited there and saved into the rig file (💾 Save the rig
file).

## Limits

- Only the cases above are on it; other creatures' and machines' pushes are still hand-coded until moved
  (see [Moving a case onto it](#moving-a-case-onto-it)).
- A sail's net is 8 × 8 points (cells ~2 m): a round shot and a chain shot part the threads of the cell they go
  through alike; the chain's is the lower line load (its force over a wider rim). `sail.gustPeak` is a tuned number
  (a sound topsail splits in a whole gale, holds in a stiff breeze), not measured.
- A gale splits a sail at its middle, where it bellies most; not at a clew or along a seam first.
- A pressed sheet's tear load is its static strength: a push held below it never wears it (no fatigue).

## History

[PLAN3 GV](../../plans/history/plan3-gr-hb.md#phase-gv--forces-from-a-rigs-animation-rigforces) ·
[PLAN3 GP](../../plans/history/plan3-ga-gq.md#phase-gp--the-rig-workbench-made-real-hit-zones-hit-it-view-physics-rigdamage) ·
[PLAN3 GW](../../plans/history/plan3-gr-hb.md#phase-gw--the-ships-and-the-sea-from-their-files-filesships) ·
[PLAN3 GX](../../plans/history/plan3-gr-hb.md#phase-gx--the-vehicles-and-aircraft-from-their-files-filesvehicles) ·
[PLAN3 GZ](../../plans/history/plan3-gr-hb.md#phase-gz--buildings-props-trees-and-machines-from-their-files-filesprops)
