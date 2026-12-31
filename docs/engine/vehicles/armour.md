# Armour: the tank's gun, the rocket truck, the naval launcher

The armour range scenario and the weapons on it: the tank's turret, gun, fire control, crew at war and
its rounds' ballistics and impacts; the 6×6 rocket truck's pod and its ripple; the naval canister
launcher. Their numbers live in their rig files' tuning (live in the Rig workbench's Tuning).
Main files: `sim/tankDynamics.js`, `sim/tankGun.js`, `sim/launchers.js`, `ai/tankCrew.js`,
`sim/tankTurret.js`, `sim/tankCrush.js`, `sim/reaction.js`, `sim/ordnance.js`, `render/tankFx.js`,
`rig/tankMesh.js`, `library/models/rocketTruck.json`, `library/models/navalLauncher.json`; tuning in
`public/examples/rigs/tank.rig.json`, `rocket-truck.rig.json`, `naval-launcher.rig.json`.

## The armour range

Scenario **Armour range** (`?scenario=armourRange`; `&walk=1` to walk it): a 300 × 120 m range of soil at
11:00 in summer.

- A tank at its near end shoots at a **bunker** 70 m down the range (a concrete `wall` 8 m long, 3 m high,
  2 m thick) every 12 s, its rounds in turn `HE HE APFSDS` (the tank's `ammo`).
- A second tank with one man aboard drives a lap round it (filmed: 🎬 Movie › ▶ Play movie).
- A brick wall to drive through; a rocket truck firing a ripple of six at three concrete walls ~230 m off
  every 60 s; a naval launcher; an **earth berm** 9 m high across the far end, where a round that misses
  ends.
- Things to crush on the driving tank's lap, out of the firing lane (z 30–50): a car across its way at
  (60, 21), three crates and two stacked (70, 21.5), three drums (79, 22.5), a fence (87, 24) on its way
  out; a pond in a low bank (90, 87; a metre of water) and a birch sapling (52.5, 80) on its way back.
- **Check fire** (`sim/launchers.js rangeClear`, tuning `range.*`): a range tank's own sector shot is held
  while any other vehicle is within 6 m of the line of fire out past the target or within 20 m of the
  point of aim, now or where it will be in 2 s.

## The tank

### The turret and the gun

(`sim/tankDynamics.js`; tuning `drive.*`: 62 t, 1.1 MW, reload 6 s.) The turret traverses at its drive's
**40°/s** and the gun elevates at **4°/s** (−9° to +20°, stabilised), laid by the fire control
(`c.td.lay`) or by hand. Firing, the barrel recoils (back 0.55 m over ~0.46 s, drawn) and the hull takes
the round's momentum (`sim/reaction.js hullKick`: a 120 mm HE 35 kN·s, an APFSDS 26 kN·s): it surges back
~0.5 m/s (braked out in a few cm), nods back on its torsion bars (~0.8°) and, the turret turned, rolls away
from the shot (~2.5°), drawn by `c.pitchS` and `c.rollS`. A parked tank (handbrake on, no throttle) stays
where it is. The mesh (`rig/tankMesh.js`) eases to the stepped angles each frame, so the turret turns
smoothly between sim steps; the recoil and muzzle flash run on the screen's clock.

### Crushing what it drives over

(`sim/tankCrush.js`, tuning `crush.*`; the physics in
[physics/destruction.md](../physics/destruction.md#tanks-crush-what-they-drive-over-simtankcrushjs).)
Walls, fences and crates go by their bending strength against its push (a brick garden wall goes down, the
2 m concrete bunker stops it); cars are shoved, climbed and crushed flat (roof to the sills, the glass out,
the hull riding up over them); loose crates and drums flattened, a sapling snapped, a pond waded with a bow
wave (its depth read under its own hull: `waterAt(w, x, z, under)`). Its drivers do not stop for what it
crushes; the range lap goes straight (`'ram'`) at the crates and the sapling and plans through the pond by
a waypoint in its middle. On the ground it sits on its tracks (`sim/groundContact.js`: a track's long
patch, 0.5 m under its hull).

### The fire control

(`sim/launchers.js tankFireControl`, tuning `watch.*`.) Between shots it watches its sector (±50° at
15°/s, a 1.5 s pause at each end); 4.5 s before a shot it lays on the target (`laySolution`: the elevation
with the round's drag counted, `sim/tankGun.js ballisticSolution`: at 2 km the HE round needs ~1.5 mrad
more than the drag-free arc, which falls ~3 m short), and fires once laid, loaded, due and the line of fire
clear. It aims 0.8 m up the target and, once that is gone, at the nearest part still standing within 4 m,
low first. Your tank's fire control is off: you lay it.

### A crew at war

(`ai/tankCrew.js`, tuning `crew.*`, `targets.*`.) A tank with a crew of a side looks for what is hostile
every 0.5 s (hostile vehicles, a tank first; men on foot; you), within 1.5 km and in the commander's sight
over the turret (the ground, walls; its own and the target's voxels passed over). It lays on where the
target will be when the round gets there (its velocity × the time of flight), APFSDS for armour and HE for
the rest, and fires when laid within 0.35 m, loaded and the line clear of anyone else. On the move beyond
250 m the driver stops for the shot (the short halt, `c.halt`: `sim/cars.js` holds it braked) and drives
on; a tank with no route of its own drives to where it last saw the enemy. Nothing hostile: the sector
watch. A crew at its posts does not run to look at a blast (`ai/squad.js` investigate), so the first shot
costs ~70 ms, its impact a few ms.

- **Hits on vehicles**: a round on a vehicle's own voxels hits the vehicle (`sim/ordnance.js carHit`, by
  the part struck). A tank's armour is by the side struck (`ARMOUR`, tuning `armour.*`: the rod 0.2 of its
  damage on the front, 1 on the side, 1.4 at the back; HE 0.08 / 0.2 / 0.35); its fighting compartment or
  its engine gone, it is knocked out.
- **Fire missions**: one called on a mark (`ai/fireSupport.js`) lays it on the mark and fires HE when due.
- **The commander in his hatch**: the second man of a crew stands in his open hatch on the turret
  (`tankHatch` clip: hands on the rim, looking round, now and then the binoculars), turned with the turret,
  his feet inside it with the rim at his waist; hit, or hostile men on foot within 40 m, he goes down
  inside and shuts it for 8 s.

### The voxel turret and gun turn

(`sim/tankTurret.js`.) The hull's body is taken without them; they are two moving bodies of the same
owner, put in the grid where the drawn turret and gun are (turned on the ring, the gun at its elevation),
restamped when they have turned half a voxel at the muzzle. A round or a blast meets the turret where it
is drawn.

### The rounds and their impacts

- **Flight** (`sim/tankGun.js ROUNDS`: tank.rig.json's munitions, their lumped drag `drag.k`, [munitions](../editor/rig-files.md#munitions-what-it-fires-as-data)): **HE** at 1050 m/s (10 MJ) and **APFSDS** at 1700 m/s (a
  penetrator of 0.65 m steel equivalent), each under gravity and drag (dv/dt = −k|v|v), stepped in straight
  pieces of at most 30 m tested against the voxels (`ordnance.firstHit`, the tank's own voxels skipped).
  One that leaves the world is a `roundLost` event. The shot is a 140 dB report, a `cannon` event and a
  2 MJ blast on the ground before the muzzle (dust).
- **HE** breaks out up to five voxels of concrete, brick or stone round where it struck (voxels of 0.3 m
  or less fly whole, bigger ones as chips), then bursts (`explode`, its fragments, a dust shockwave).
- **APFSDS** goes through on a budget: each material counts as (7850/ρ)^1.3 less than steel (0.65 m of
  steel is ~3.2 m of concrete); it throws the voxels ahead of it out and spalls the back face; through, it
  flies on with √(what is left) of its speed; stopped inside, the voxel it stopped in is cracked.
- Into the ground: a crater's blast and a scorch. A vehicle hit takes a shell's damage (×3 for APFSDS,
  ×1.5 for HE); a man 150.
- **The bunker comes down by its load paths** (`sim/tankGun.js undermine`): with less than half of its
  foot left (cracked voxels counting for what is left of them), or its centre of mass no longer over what
  is left, it comes down whole, toppled into rubble (up to 400 voxels thrown outwards, the higher the
  further). Else each voxel further than 1.6 m from an intact voxel of its foot along the structure (up a
  column free, sideways or down a voxel each) or cut off from it falls; the world's own ground support does
  the rest. Several hits at its foot bring it down over the breach.

### Drawn

(`render/tankFx.js`.) The tracer, drawn from the muzzle with its head where the round is, along the path as
the sim flies it (the arc and all), a streak of 0.05 s of flight behind it; once it has struck, the streak
runs into the point of impact and fades over 0.5 s. The muzzle's fireball, its ring of smoke, the gun smoke
drifting off and the dust ring the blast raises; an HE burst's fire, dark smoke and dust of the material's
colour; APFSDS sparks and dust, a cone of spall dust out of the exit hole; the impacts' flash from one light
made at the start (a light added later would recompile every material).

## The rocket truck

`library/models/rocketTruck.json`: a 6×6 truck (7 × 2.4 × 2.6 m, 300 l of fuel) carrying one launcher pod of six
rockets on a turntable over its rear axles, drawn by `rig/rocketTruckMesh.js`. Parameters: soldiers of its
side in it (0–4; the first drives round its drawn route), paint, `fireEvery` (a ripple by itself every n s
when nobody drives it; 0: never) at its target (`fireAtX`, `fireAtZ`).

- **The pod** (`sim/launchers.js`, `c.rl`; tuning `pod.*`): it turns (0.35 rad/s) and elevates
  (0.18 rad/s) to its aim, then fires its rockets one after another every 0.6 s (a ripple), each out of
  the pod at 30 m/s with its motor after (60 m/s² for 3 s: `sim.fireRocket`, a blast where it hits). A new
  pod after 60 s. The elevation is found from the rockets' own flight (`rocketRange`, `podAim`: a bisection
  on the flat arc), not a guess. API: `rippleAt(c, p)`, `podAim(c, p)`, `podLine(c)`. Events
  `rocketLaunch`.

## The naval launcher

`library/models/navalLauncher.json`: four anti-ship missile canisters side by side on a deck rack, raised 35°; put it
on a ship's deck or a pier (it points +z). Every `every` s (0: never) a missile leaves the next canister
(`w.navalLaunchers`, tuning: `canisters` 4, `angle` 35°, `boost` 45 m/s out of the canister, `burn` 6 s of
motor, `energy` 2.2 MJ warhead): its booster's flame, then its long burn. Event `missileLaunch`.

## You

(`player/carDrive.js`.) **E** by the tank or the truck; **W/S**, **A/D** drive (the tank turns on the spot),
**J/L** the turret (the truck's pod), **I/K** the gun, **Space** fires ("Loading (n s)" until loaded; on the
truck: the pod up and a ripple at its aim). Your shots take the next round of the tank's `ammo`.

## Tests

`test/armourRange.test.js` (traverse and elevation rates, the sector watch and lay, recoil, drop and round
speeds, hits on the bunker, no round lost without an impact, HE on concrete, APFSDS through with spall, the
bunker down over the breach, a shot's cost), `test/military.test.js` (the tank on its tracks and through a
brick wall, the rocket truck's ripple, the naval launcher).

## Limits

- HE breaks at most five voxels a round.
- A structure's load paths are its voxels' (no reinforcing steel: a slab does not hang off its rebar).
- A tank crew has no infantry tactics of its own (it does not reverse into cover or keep a hull-down
  position).
- The commander in his hatch is drawn as the sculpted figure only (the stand-ins stand in full).
- A truck's tyres are four; the rocket truck's six drawn wheels have no tyres
  ([cars.md](cars.md#limits)).

## History

[PLAN3 AP](../../plans/history/plan3-m-az.md#phase-ap--the-armour-range),
[DC](../../plans/history/plan3-da-dn.md#phase-dc--forces-damage-and-destruction-action-and-reaction-fragments-that-hit-walls-that-fall-tanks-that-crush),
[HH](../../plans/history/plan3-hc-hi.md#phase-hh--a-kinds-numbers-layout-and-routines-in-its-rig-file-rigtuning)
