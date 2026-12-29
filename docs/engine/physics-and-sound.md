# Impacts, rigid bodies, floating and sound

This page is the index of the physics and sound documentation, which is split by subject into
[physics/](physics/) and [sound/](sound/). Each file describes the engine as it is now: what the
subsystem does, how to use it, its files and its limits; the history of how it was built is in the
PLAN3 phases each file links.

The subjects: forces and damage, vibration, quakes and meteors, bullets and blasts, destruction
(fragments, collapse, glass, a body flung, the one collision rule), floating by Archimedes, the
rigid-body engine (in the voxel world, furniture as bodies, ragdolls), gravity and time zones,
ropes, cloth and soft bodies, the forces from a rig's animation, and the sound synthesised from
the physics, the scene's sound and the voices. The vehicles themselves are in [Vehicles](vehicles.md).

| File | What it covers |
| --- | --- |
| [physics/impacts-and-quakes.md](physics/impacts-and-quakes.md) | Impacts, vibration and earthquakes |
| [physics/ballistics-and-blasts.md](physics/ballistics-and-blasts.md) | Ballistics and blasts |
| [physics/destruction.md](physics/destruction.md) | Forces, damage and destruction |
| [physics/floating.md](physics/floating.md) | Floating |
| [physics/rigid-bodies.md](physics/rigid-bodies.md) | Rigid bodies |
| [physics/gravity-and-time-zones.md](physics/gravity-and-time-zones.md) | Gravity and time zones |
| [physics/lines-cloth-and-soft-bodies.md](physics/lines-cloth-and-soft-bodies.md) | Lines, cloth and soft bodies |
| [physics/cables.md](physics/cables.md) | Cables: one data model, the editor and the assistant (FEAT-394 to FEAT-407) |
| [physics/rig-forces.md](physics/rig-forces.md) | Forces from a rig's animation |
| [sound/physics-sounds.md](sound/physics-sounds.md) | Sound from physics |
| [sound/scene-and-voices.md](sound/scene-and-voices.md) | The scene's sound and the voices |

## Where each old section went

The headings below are the old sections of this file, kept so that links and code comments that cite them still
land here; each points to where that subject is described now.

## Impacts: force, damage, shockwaves

Now in [Impacts, vibration and earthquakes](physics/impacts-and-quakes.md#impacts-force-damage-shockwaves).

## Vibration and pressure waves (sim/shake.js; PLAN3 CY)

Now in [Impacts, vibration and earthquakes](physics/impacts-and-quakes.md#vibration-and-pressure-waves-simshakejs).

## Earthquakes and meteor strikes (sim/quake.js, sim/meteors.js; PLAN3 CZ)

Now in [Impacts, vibration and earthquakes](physics/impacts-and-quakes.md#earthquakes-and-meteor-strikes-simquakejs-simmeteorsjs).

## Bullets: ricochet, penetration, embedding (sim/ballistics.js; PLAN3 BN)

Now in [Ballistics and blasts](physics/ballistics-and-blasts.md#bullets-ricochet-penetration-embedding-simballisticsjs).

### A bullet's flight: drop, drift and the bullet cam (sim/bulletFlight.js, sim/camRound.js; PLAN3 CV)

Now in [Ballistics and blasts](physics/ballistics-and-blasts.md#a-bullets-flight-drop-drift-and-the-bullet-cam-simbulletflightjs-simcamroundjs).

### Cases and magazines as things (sim/brass.js)

Now in [Ballistics and blasts](physics/ballistics-and-blasts.md#cases-and-magazines-as-things-simbrassjs).

## Sound from physics

Now in [Sound from physics](sound/physics-sounds.md#the-synthesis).

### Wooden floors creak

Now in [Sound from physics](sound/physics-sounds.md#wooden-floors-creak-simboardsjs).

### The scene's sound: one owner, its ambience from what is in it, the blades (PLAN3 DX)

Now in [The scene's sound and the voices](sound/scene-and-voices.md#the-scenes-sound).

### The vehicles heard: one pool, one engine voice (audio/vehicleVoices.js; PLAN3 EH)

Now in [The scene's sound and the voices](sound/scene-and-voices.md#the-vehicles-heard-one-pool-one-engine-voice-audiovehiclevoicesjs).

## Floating: Archimedes (boats, the carrier)

Now in [Floating](physics/floating.md#floating-archimedes-boats-the-carrier).

## Rigid-body physics (src/physics)

Now in [Rigid bodies](physics/rigid-bodies.md#rigid-body-physics-srcphysics).

### In the voxel simulation (physics/simPhysics.js)

Now in [Rigid bodies](physics/rigid-bodies.md#in-the-voxel-simulation-physicssimphysicsjs).

### Furniture as bodies (sim/furniture.js; PLAN2 K)

Now in [Rigid bodies](physics/rigid-bodies.md#furniture-as-bodies-simfurniturejs).

### Ragdolls (physics/ragdoll.js, operator/ragdoll.js)

Now in [Rigid bodies](physics/rigid-bodies.md#ragdolls-physicsragdolljs-operatorragdolljs).

## Gravity and time zones (sim/gravity.js, sim/timeZones.js)

Now in [Gravity and time zones](physics/gravity-and-time-zones.md#gravity-and-time-zones).

## Forces, damage and destruction (PLAN3 DC)

Now in [Forces, damage and destruction](physics/destruction.md#forces-damage-and-destruction).

### Action and reaction (sim/reaction.js)

Now in [Forces, damage and destruction](physics/destruction.md#action-and-reaction-simreactionjs).

### Fragments (sim/fragments.js)

Now in [Forces, damage and destruction](physics/destruction.md#fragments-simfragmentsjs).

### Walls that fall under their own weight (sim/collapse.js)

Now in [Forces, damage and destruction](physics/destruction.md#walls-that-fall-under-their-own-weight-simcollapsejs).

### Tanks crush what they drive over (sim/tankCrush.js)

Now in [Forces, damage and destruction](physics/destruction.md#tanks-crush-what-they-drive-over-simtankcrushjs).

### The meteor strike's stall (PLAN3 CZ's, traced)

Now in [Forces, damage and destruction](physics/destruction.md#the-meteor-strikes-load).

## Glass: the light through it, hurt by it, a shard as a mirror (PLAN3 DM)

Now in [Forces, damage and destruction](physics/destruction.md#glass-the-light-through-it-hurt-by-it-a-shard-as-a-mirror).

## One blast, one ray, one flight (PLAN3 EF)

Now in [Ballistics and blasts](physics/ballistics-and-blasts.md#one-blast-one-ray-one-flight).

### One blast (sim/blast.js, sim/blastLaw.js)

Now in [Ballistics and blasts](physics/ballistics-and-blasts.md#one-blast-simblastjs-simblastlawjs).

### One ray walker (sim/raycast.js)

Now in [Ballistics and blasts](physics/ballistics-and-blasts.md#one-ray-walker-simraycastjs).

### One flight (sim/projectiles.js)

Now in [Ballistics and blasts](physics/ballistics-and-blasts.md#one-flight-simprojectilesjs).

## A body flung (sim/flung.js; PLAN3 EK)

Now in [Forces, damage and destruction](physics/destruction.md#a-body-flung-simflungjs).

## One line simulation: ropes, cables, chains and cloth (PLAN3 EG)

Now in [Lines, cloth and soft bodies](physics/lines-cloth-and-soft-bodies.md#one-line-simulation-ropes-cables-chains-and-cloth).

### Cloth cut, torn and drawn aside (PLAN3 EX)

Now in [Lines, cloth and soft bodies](physics/lines-cloth-and-soft-bodies.md#cloth-cut-torn-and-drawn-aside).

### A tear that widens (PLAN3 GD)

Now in [Lines, cloth and soft bodies](physics/lines-cloth-and-soft-bodies.md#a-tear-that-widens).

## A voice of his or her own (PLAN3 EN)

Now in [The scene's sound and the voices](sound/scene-and-voices.md#a-voice-of-his-or-her-own-audiovoicejs).

## One collision rule: what breaks and what is marked (sim/contact.js; PLAN3 FD)

Now in [Forces, damage and destruction](physics/destruction.md#one-collision-rule-what-breaks-and-what-is-marked-simcontactjs).

## Soft bodies: closed skins in the line solver (sim/softBodies.js; PLAN3 FF)

Now in [Lines, cloth and soft bodies](physics/lines-cloth-and-soft-bodies.md#soft-bodies-closed-skins-in-the-line-solver-simsoftbodiesjs).

## The ship on the engine (PLAN3 GN)

Now in [Floating](physics/floating.md#the-ship-on-the-engine).

## Forces from a rig's animation (sim/rigForces.js; PLAN3 GV, FEAT-201)

Now in [Forces from a rig's animation](physics/rig-forces.md#forces-from-a-rigs-animation).

## Known limits

Each file now ends with its own **Limits** section:

- [Impacts, vibration and earthquakes](physics/impacts-and-quakes.md#limits)
- [Ballistics and blasts](physics/ballistics-and-blasts.md#limits)
- [Forces, damage and destruction](physics/destruction.md#limits)
- [Floating](physics/floating.md#limits)
- [Rigid bodies](physics/rigid-bodies.md#limits)
- [Gravity and time zones](physics/gravity-and-time-zones.md#limits)
- [Lines, cloth and soft bodies](physics/lines-cloth-and-soft-bodies.md#limits)
- [Forces from a rig's animation](physics/rig-forces.md#limits)
- [Sound from physics](sound/physics-sounds.md#limits)
- [The scene's sound and the voices](sound/scene-and-voices.md#limits)
