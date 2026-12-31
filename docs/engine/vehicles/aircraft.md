# Aircraft: the helicopter, the jet, into space

The utility helicopter (flown by its own pilot model with a crew that fights from the doors, or by you),
the carrier's jets (rockets, damage by part, ejection) and the flight into space up to the orbiting
spaceship, with its decompression.
Main files: `public/library/models/helicopter.json`, `ai/helicopter.js`, `render/heliMesh.js`, `render/helis.js`,
`player/heliFlight.js`, `rig/heli.js`, `rig/heliStage.js`, `player/flight.js`, `library/models/jetFlight.json`,
`library/models/carrierDeck.json`, `library/models/carrier.json`, `library/models/spaceship.json`, `sim/vacuum.js`, `sim/breach.js`.

## The helicopter: crew, door guns, fast-rope, and how it comes down

Model `helicopter` (editor group *Vehicles*; `public/library/models/helicopter.json`, flown by `ai/helicopter.js`, drawn
by `render/heliMesh.js` / `render/helis.js`) is a Black Hawk-sized utility helicopter: main rotor, tail
rotor on the right of the fin, an open cabin with sliding doors each side, skids, roof engines, a fuel
tank under the floor, cockpit glass. The object is its landing zone; it comes from an offset (in the
air, or on the ground with the rotor still: it spins up first) and flies its **mission**:

- *insert*: approach, flare to a hover over the zone, cables out of both doors, the troops fast-rope
  down, cut, climb away and circle;
- *land*: touch down, the troops jump out, off again;
- *overwatch*: circle the zone, doors open, guns;
- *hover*.

Parameters: soldiers in the back (0–8), door guns (both / left / right / none), **side** (*enemy*: red,
brings their soldiers; *friendly*: blue, yours), altitude, cruise speed, hover height, rope length,
orbit radius, call sign, paint.

- **Flight**: a pilot model, not blade aerodynamics: the velocity he wants (to a point, slowing to stop
  at it; round a circle; up or down) within a helicopter's accelerations (less with a hurt engine); the
  attitude follows (nose down to speed up, nose up in the flare, banked in turns). The rotor spins up in
  9 s before it can lift and runs down after landing; the doors slide.
- **Crew**: pilot (right seat), co-pilot, then one door gunner per gun, then troops on the benches. They
  are the simulation's soldiers (`world.enemies`, drawn by `render/enemies.js`: seated, at the gun,
  crouched in the door, on the rope), held in their seats (`guardCtl`, `aboard`) and posed in the
  helicopter's frame: each man and his weapon tilt with its pitch and roll (`e.frame`, `e.seatYaw`), and
  his eye (`e.eye`) and muzzle are where they really are when he looks and shoots.
- **Who they shoot at**: an *identified threat*, not just you. The men in the back look out of the
  doors, the pilots through the glass, and notice what they see as soldiers do (`ai/perception.js
  perceive`: distance, light, smoke, a moment to notice, sooner where rounds came from or where a
  friendly squad has its threat); what one man identifies the whole crew knows (`h.known`). Contacts
  (you on foot, soldiers, dragons, other helicopters) each have a **side** (`ai/sides.js`: you and
  friendly helicopters *blue*, the simulation's soldiers *red* unless set otherwise, a dragon everyone's
  enemy). Of the hostiles identified and in sight out of his door the gunner picks the most dangerous
  (`threatScore`: shooting at them ×4, a dragon or helicopter over a man, nearer and more exposed
  first); a friendly in the line of fire holds it; unidentified or friendly contacts are never fired at.
  Armed (ai/heliArms.js), its chin gun's rounds, rockets and missiles are heli.rig.json's munitions (their lumped drag
  `drag.kv` and game numbers: rate, spread, damage, HE energy, flight life, minRange, turnG, nav;
  [munitions](../editor/rig-files.md#munitions-what-it-fires-as-data)), its flares its `flare.*` tuning, its armament
  presets (gunship, attack, escort) its `armament.*` tuning and their weights `armsKg.*`; the cars' and boats' pintle
  guns' bursts, ammunition and range its `pintle.*` (ai/mountedGuns.js `MOUNTS`). All of it live in the Rig workbench
  (Munitions, Tuning; FEAT-206 WP-MUN2).
  With a door open the **gunner** fires the pintle machine gun (bursts, spread by the helicopter's speed
  and vibration) and the **troop by the door** (on one knee, weapon ready, covering below and outward;
  during a fast-rope the next man down) fires his own weapon, both through `sim/wounds.js shoot`: real
  rounds that wound a soldier, strike a dragon, hit another helicopter's parts, or you. Fire teams of the
  two sides see each other as hostiles too (`squadHostiles`), so troops roped down from a friendly
  helicopter fight the red ones, not you.
- **Fast-rope**: the cables are `world.ropes` entries (`{ kind: 'fastrope', top, bottom, owner,
  attached }`): the helicopter writes `bottom` once and moves `top` with the door every step; each
  trooper is handed to `ai/rope.js startRope` (retried each step: one man every 3.2 m); off the rope his
  squad (`ai/squad.js`) has him again.
- **Hit parts** (`sim/vehicleZones.js VEHICLE_ZONES.helicopter`): cockpit (a pilot is hit; both down:
  nobody flies it), mast, engines, fuel tank, tail rotor, tail boom, main rotor blades (a round through
  the spinning disc meets a blade 30 % of the time), cabin (the men in the back are hit), skids. Bullets
  (`shoot`), arrows and rockets (`sim.hitEnemy`) and blasts (`explode`) find them.
- **Coming down** depends on what went:
  - *tail rotor / boom*: no yaw control; the fuselage spins round the mast faster and faster while it
    sinks at ~5–6 m/s, a spinning hard landing the crew survive. A boom shot through breaks off at its
    root and falls as one piece (boom, fin and tail rotor, tumbling, hurting whoever it lands on), the
    nose dropping without its weight aft;
  - *main rotor / mast*: no lift, it drops and tumbles, the blades fly off (and hurt whoever they land on);
  - *engine*: autorotation, a ~9 m/s glide with forward speed and a flare to a hard landing;
  - *fuel tank*: it burns, the pilot puts it down at once (too long in the air: it blows up).

  Every touchdown and crash goes through `sim/impact.js` (force, shockwave, sound); a crash hurts the men
  by how hard it was; a torn or burning tank lights the fire simulation (`sim.ignite`, a torch) and may
  explode; the survivors climb out and fight on.
- **Rig** (*Helicopter* in the Object drop-down, `rig/heli.js`, `rig/heliStage.js`): parked, start-up,
  hover, transit, approach & flare, land, doors, fast-rope, door gunners and troops firing, and the four
  ways of being shot down; soldiers and door guns, the hit parts shown and resized, damage on click
  (bullet, shell, rocket), the crew's state and the radio. The stage's targets are identified like anyone
  else and the rounds hit them (100 HP each: lit up when hit, knocked over when down).
  URL: `?mode=rig&obj=helicopter&hact=fastRope&hzones=1&hsteps=n&hfollow=1&hhits=tailRotor`.

## Flying the helicopter

Walk up to a helicopter on the ground (parked, landed, or started on the ground) and press **E** by its
cockpit (`player/heliFlight.js`): you take the pilot's seat. An enemy crew climb out and fight; a friendly
pilot moves to the back, a friendly crew stay at the guns and on the benches. The rotor runs up first
(9 s) before it will lift.

| Key | Does |
|---|---|
| **W/S** | collective (let go: it holds its height) |
| **mouse** or **arrow keys** | cyclic: nose down to fly forward, bank to turn (mouse up: nose up, as in the jet; the stick centres itself) |
| **A/D** | pedals (at speed a bank turns you too) |
| **G** | at a steady hover low enough for the ropes: the troops fast-rope down; the ropes are cut when all are down (G again with nobody on them: cut now) |
| **E** | climb out once it is on the ground and still |

The crew in the back fight from the open doors on their own (identified threats, above). The hit parts and
ways of coming down are the same as for its own pilot: a tail rotor shot away spins you round the mast (the
pedals do nothing; more collective, faster), a dead engine autorotates (the collective can only spend the
rotor's spin: save it for the flare), no rotor drops you, a burning tank gives you 14 s to put it down;
rounds through your side of the cockpit hit you. A crash puts you out of the wreck, hurt by how hard it
was. Chase camera; the instruments show collective, rotor speed, height, speed, attitude, troops, contacts
and damage.

## Flying the jet (carrier scenario)

(`player/flight.js`.) Walk up to any jet on the flight deck and press **E** (the two on the bow catapults
face down the deck, clear of the deck park).

- **W/S** throttle (on the deck, full throttle fires the catapult), the **mouse** pitches and rolls,
  **A/D** rudder, **Space or a click fires a rocket** from under the wings.
- A rocket's motor burns 3 s, then it flies on ballistically and explodes in whatever it hits (the
  island's hills, the house, the trees, the ship; that zone is built first if you have not been there).
  The explosion throws debris, breaks windows and starts fires; a rocket into the sea just splashes.
- Lift grows with the square of the speed, so the jet sinks when slow. Banking turns it.

**Damage** changes how it flies; the HUD lists each part:

| Part | What damage does |
|---|---|
| Wings | Less lift and more drag. The jet rolls towards the damaged wing; a wing torn off sends it into a spin. |
| Engine | Less thrust and smoke. Past 60 % it catches fire, and the fire keeps eating into the engine, the tail and the fuel tank. |
| Tail | Sluggish controls and a pitch wobble. |
| Fuel tank | It leaks; dry, the engine stops. A burning, holed tank can explode. |

Damage comes from blasts (your own rockets fired too close, a bursting tank), flying through flames, hot
gas or smoke, scraping a wing tip or the tail on something, and heavy landings. Nose first into something,
into the sea, or landing far too hard is a crash; a jet shot to pieces (both wings gone, or almost
everything wrecked) breaks up in the air. Either way the fuel explodes where it comes down (at least as
hard as a rocket, more with a full tank) and starts fires. The seat fires on its own and you come down
under the parachute as if you had pulled the handle; only in space (no air for a parachute) are you
brought back to the ship.

- **X ejects.** The rocket seat throws you clear (also on the deck). The parachute opens after 1.2 s and
  you come down at ~5 m/s, drifting with the wind; A/D or the mouse pulls a toggle and turns it, S or Space
  pulls both (a flare: it brakes, the sink checked for a moment). [The parachute](#the-parachute) is the
  shared cloth, cable and air physics, not a set speed. Land on the deck or the island and walk on; land in the sea and the ship's boat picks you up.
  Hitting the ground before the canopy opens hurts. The empty jet flies on, nose dropping and rolling off,
  until it comes down and explodes.
- **To land**, stop on the deck or flat ground (S brakes) and press **E**. The jet becomes voxels again
  where it stands, its damage, fuel and remaining rockets kept; it can burn and explode like everything else.

## The parachute

(FEAT-2, WP-CHUTE.) Every parachute is one physics: sim/parachute.js, its kinds data in
src/files/rules/chutes.json: `round` (a pilot's steerable 8 m round, the ejection seat's), `ramAir` (a 230 sq ft
square), `drogue` (1.6 m), `cargo` (a 19.5 m round for a tonne), and the flares' little chutes
(`signalFlare`, `illumFlare`). The pilot's is sim/ejection.js `Chute` (the seat, man-seat separation, the canopy,
the landing; the player's: player/flight.js; a flight's pilots: ai/flight.js; the rig: rig/vehicles.js).

- **The law** (both forms): the air relative to the canopy (sim/wind.js `windAt` with the weather's gusts, less its
  own motion), its dynamic pressure at the air's density by height (`airDensity`), drag along it (`Cd`), lift
  across it in the plane of its heading (`Cl`: a round's drive, a ram-air's wing); one toggle turns it, both brake
  it (more drag and lift: the flare). No fixed fall speed: the round comes to ~4.9 m/s down and ~3 m/s forward at
  sea level with 100 kg (`steadyGlide`), faster high up; the ram-air ~3.8 down and ~9.5 forward; a drogue holds a
  man to ~30 m/s; the cargo round a tonne to ~8.7 m/s.
- **Opening, breathing, collapsing**: the pack opens 1.2 s after the seat fires and the canopy goes out on its
  lines into the air past him; the air rammed into its mouth fills it over its inflation distance (~6 diameters
  of air for a round), the faster he falls the faster; it breathes (its wake's pulsing). When the air leaves its
  mouth (a downdraught, the air from above or the side, on the ground in still air) it empties and collapses,
  and fills again when the air comes back into it.
- **Near the eye** (`kind.near` m; the player's own always): a cloth net of the one line solver
  ([lines, cloth and soft bodies](../physics/lines-cloth-and-soft-bodies.md#a-parachute-on-the-solver)): the
  round's flat circular canopy a disc of the grid, its panels pressed out by the ram's pressure inside it through
  `net.force` like the sails, its suspension lines and risers cords of the same net (two-way), the risers on the
  harness at his shoulders, the toggles shortening the brake lines on their side; what pulls him is the risers'
  tension. Its pull is the law's for the area its shape shows the air, so near and far come down alike (within
  ~5 %: test/parachute.test.js). A round holes it (`c.shoot`: its leaks let the pressure out), a pull past its
  strength tears it, a snag (`env.snags`: a branch, a roof's edge) catches it and holds him or rips; the ground,
  the water and the voxels stop it. render/pilotFigure.js `drawCanopy` draws its whole panels and its lines.
- **Far off**: the filled shape, the same law on one point, its axis lagging the way its lines pull; the dome
  drawn as open as it is. Cost: far ~0.003 ms a step; near round ~0.25 ms, cargo ~0.2, drogue ~0.07 (a 13- or
  7-point grid, 24–32 lines). The flares' chutes stay on the far form (`chuteDrift`: their star's weight
  against their canopy's drag in the wind: sim/signalFlares.js).
- **Down**: on the ground (a PLF over 2.5 m/s) the canopy still on him falls in on itself in still air; in a
  wind it fills on its side and drags him along the ground against his friction until he gets it off
  (`kind.release` s: `'released'`); in the water it drags him against the water's drag, and in a light wind it
  comes down over him (`'canopyOver'`), soaked, sinking.
- **The helicopter's flares** (sim/ordnance.js `'flare'`) are IR decoys: no parachute, their pellet slowed by its
  own drag.

## Into space (carrier scenario)

**Hold B for the booster**: far more thrust than the engine, burning 25 litres of fuel a second. The air
thins with height (a 350 m scale height, squeezed to fit the game) and lift, drag and the control surfaces
fade with it; thrusters take over the steering. Gravity fades too and is gone above ~2.2 km. The sky goes
black and the stars come out. Above ~1.5 km you are in **space**:

- Flight is Newtonian: thrust along the nose, momentum kept (turning the nose does not turn your path).
- S at zero throttle fires the braking thrusters.

The **spaceship** (`library/models/spaceship.json`) orbits 2.4 km up and is built when you come within 60 m.

- **Docking**: fly slowly (under 4 m/s) up to its docking port and the jet locks on; you go aboard through
  the airlock. **Undocking**: the docking port inside the airlock (E) puts you back in the jet.
- **Impacts**: bump the hull slowly and you bounce off; ram it fast and you crash and explode against it.
- **Going home**: fly back down; coming in too fast through thin air heats the airframe (re-entry damage
  and flames).
- **No ejecting up there**: no air for a parachute.

Inside you walk and fight as anywhere else (grenade, bow, extinguishers). The main corridor runs from the
bridge (big windows) to the engine room (machinery, cable trays, a propellant tank), past the crew
quarters, the mess, the cargo bay, a lab and the airlock. Guards walk the corridor; a cable fire starts in
the engine room after 40 s.

### Decompression

**Decompression** (`sim/vacuum.js`) is flooding the other way round (`sim/breach.js`): on a ship holed
below the waterline the sea is the higher pressure and comes in; in space the cabin air is, and goes out.
Breach the hull with a grenade or rocket, shoot out a window, or open both airlock doors, and every space
connected to the hole empties:

- Each compartment (air cells joined through open faces; closed doors and bulkheads part them) has one
  pressure. Through the hole the air leaves as a choked jet,
  ṁ = Cd·A·p·√(γ/RT)·(2/(γ+1))^((γ+1)/(2(γ−1))) (the pressure ratio to vacuum is always under the
  critical 0.528), so it empties as exp(−t/τ), τ = V / (Cd·A·0.685·√(RT)): a 1 m² hole empties 100 m³ in
  about a second, a fist-sized one takes minutes.
- The air converges on the hole: the flow potential of a uniformly expanding compartment (∇²φ = −1/τ,
  φ = 0 outside the hole) is solved, so the air is slow in far corners, faster where the way narrows (a
  doorway) and fastest in the hole (up to the speed of sound). It carries the smoke out and drags loose
  things with it: ½·ρ·Cd·A·|u−v|·(u−v) against the thing's weight and floor friction. Crates, a gas
  cylinder, debris, bodies and soldiers (who hold on harder) slide and tumble to the hole, go through and
  drift on in space (no air, no gravity). Something bigger than the hole plugs it: the leak almost stops
  until the pressure behind it (p·A, tonnes) crushes it through. What is strapped down or bolted stays.
- The oxygen goes too, so fires die. The gas cools as it expands (T ∝ p^((γ−1)/γ)) and its vapour
  condenses: a fog flash in the compartment, a white plume out of the hole.
- Interior doors close themselves once their compartment loses pressure (unless something is in the
  doorway; *Doors close themselves* in the spaceship's parameters). A closed door holds the difference:
  you cannot open it against it (18 t on a door); its equalising valve lets the air through first
  (subsonic or choked by the pressure ratio) and it opens once both sides are level, the air shared by
  volume. A door burnt or blown half away bursts when the difference is more than it can take.
- The sea's breach works the same way round: the jet of sea water coming in (√(2 g Δh)) shoves loose
  things away from the hole, deeper into the ship; the flood floats what floats; soldiers in its way are
  knocked over.
- **You**: the suction pulls you towards the hole, and below a third of cabin pressure you get hurt. Your
  breathing apparatus gives air but not pressure: get behind a closed door. The HUD shows cabin pressure;
  the sound is a roar of escaping air and doors slamming.

## Limits

- The parachute (FEAT-2): the ram-air's net is not used near the eye (`near: 0`): a single-skin net cannot hold
  a wing's shape and pitch through its opening (it balloons and snatches); it flies as the filled shape. A
  ram-air's lift and every chute's brakes are put on its net by the law, not by a wing section of its own. The
  flare and the roll on landing are the figure's poses and the sink at touchdown, not a body on the ground; no
  steering by risers, no cutaway and reserve, no line twists; a snagged canopy hangs him or rips, but no pose
  of a man hanging in a tree and no climbing down.

- The helicopter is still carried by its own pilot model (velocity tracking), and the jets
  (`player/flight.js`) are not bodies in the shared physics world; see
  [vehicle-physics.md](vehicle-physics.md) for what that means for collisions with people.
- No aerodynamics of the blades: the helicopter flies by a pilot model of wanted velocity and attitude.
- Ejecting is not possible in space (no air for a parachute): you are brought back to the ship instead.
