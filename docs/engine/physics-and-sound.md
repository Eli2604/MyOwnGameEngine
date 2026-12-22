# Impacts, rigid bodies, floating and sound

Forces and damage, blasts, sound synthesised from the physics, floating by Archimedes, and the rigid-body engine: in the voxel world, furniture as bodies (falling, pushed, breaking, burning and spreading its fire), and ragdolls (a man thrown out of a car a ragdoll in the sim).

## Impacts: force, damage, shockwaves

`sim/impact.js` is one model for every collision: a kick, a punch, a judo throw, a soldier
landing from a drop or a roll, a body falling, the dragon coming down from the sky or stamping, a
loose drum it threw hitting the ground, a jet crashing, a car door slamming, a fragment hitting a
wall. From the masses (reduced mass μ), the closing speed v and the two materials it works out
the impulse J = μ(1+e)v (e, the restitution, from the materials' hardness and damping), the
energy ½μv², the contact time (Hertz contact of the two materials: tens of µs steel on steel,
~0.1 s flesh on soil; a roll spreads a landing over ~0.35 s) and the mean force F = J / t. What it
does follows from those: blunt trauma to a person (logarithmic in the energy taken, more to the
head, less through armour and in a long contact; a landing on your feet is harmless up to
~6.5 m/s), a stagger or a knock-down by the change of speed it gives him (0.6 / 1.5 m/s), loose
objects knocked flying, voxels crushed (`sim/crush.js`) and, from ~4 kJ on, a **shockwave**
through the ground of radius 0.25·E^⅓ m (a dragon landing ~10 m, a jet crash ~60 m): a ring of
dust and clods kicked up (drawn by `render/debris.js`), people near it staggered (close in,
knocked down), loose things jumping (`render/loose.js`), the camera shaking with the distance
(`shakeAt`). Every impact is an event (`{ type: 'impact', force, impulse, energy, materials,
db, ... }`) and, when big, a `shockwave`.

    impact(simOrWorld, { pos, normal, mass, velocity, massB, materials: ['flesh', 'soil'], scale, contactTime, source, target, zone, kind, effects })
    computeImpact(o)                                   // the physics only (the rig's readout)

**Force ×**: every impact's closing speed is multiplied by its act's and its object's Force ×
(so the impulse and force ×, the energy ײ). Each act with a contact declares it in
`rig/objects.js` `ACT_IMPACTS` (`{ t, part, material, target, v }`: when as a fraction of the
act, which body part, what it hits); the Rig stage measures the part's speed off the animation,
takes its share of the body's mass (`PART_MASS`: a fist ~5 %, a foot ~12 %, a landing body all of
it) and shows a **force indicator**: the force in N on a bar, the impulse, energy, contact time,
damage, knock-down, shockwave radius and the dB, an arrow at the contact and a ring for the
shockwave, the Force × of the act and of the object as sliders, and (Sound on) the sound. The
dragon's come from the simulation's own code (`ai/dragon.js impactOf`: landing, stamp, crash,
falling dead), the jet's crash when it reaches the ground, a car door when it slams. In the
world editor the dragon, the squad and the enemies have a *Force ×* parameter. Wired in the
world: the dragon's landings, stamps and crashes, the jet crash (`sim/jetDamage.js`), parkour
drops, vaults and rolls (`ai/squad.js`, `ai/enemies.js`, your own in the walk-through), a man
falling dead, debris hitting people (`ai/enemies.js`) and walls (`sim/vessels.js`), and
whatever the dragon throws (`ai/dragonAir.js`).

**Blasts and the ground**: a blast at the ground digs a crater in loose ground (soil,
sand, grass, gravel), ~0.8 m · (TNT kg)^(1/3) across (0.4 m for a grenade), throwing the
earth up and out into a rim; the island's ground is at least 0.6 m deep, so it is never
holed through. Thin built-in sheet (floorboards, boards, hull plating) is torn out further
from a blast than solid construction; steel deck plate takes a rocket. The flash of a
blast lasts 0.8 s on the clock and, indoors, lights the place up without washing it out.
`&blast=x,y,z,energy` sets one off (for testing; a grenade is ~6e5 J).

## Vibration and pressure waves (sim/shake.js; PLAN3 CY)

One shared field of what shakes the ground and pushes the air, `w.shake`, sampled by everything
that shows it. Its **sources** are gathered from the vehicles ten times a second: a tank (or a truck
over 3.5 t) moving, a helicopter with its rotor turning, a jet; its **blasts** are added by
`explode()` (sim/explosions.js) and `battleBlast()` (sim/ordnance.js) through `shakeBlast(sim, p,
E)`, and by a supersonic jet's boom.

- **The ground**: the peak particle velocity of surface waves, PPV(r) = PPV0 · √(r0/r) ·
  e^(−α(r−r0)), r0 = 10 m, with Bornitz's loss α = π f η / c of the ground at both ends (`GROUNDS`:
  rock c 1500 m/s η 0.02, hard ground 600/0.04, soil 250/0.06, sand 180/0.1, mud 100/0.15, by the
  column's top material). A tank at 10 m: ~0.3 + 0.28 v mm/s (~3 mm/s at 9 m/s; idling 0.3), at
  6 + 0.4 v Hz; a truck by its weight; a helicopter's blade beat through the air, 0.5 mm/s under a
  low one, fading with its height; a jet ~1.2 (v/250)² mm/s, fading with its height. A blast: the
  USBM law PPV = 1140 (r/√W)^−1.6 mm/s (W kg of TNT, E / 4.6 MJ), its front running out at the
  ground's c, a sharp rise and a 0.35 s decay. `groundShakeAt(w, p)` sums them (root of squares) and
  names the strongest.
- **Felt and heard**: ~0.1 mm/s standing, 0.04 lying (`feels(w, p, { prone })`: the way to it and
  its kind). Each moving source puts a `'rumble'` noise in `w.noises` once a second that carries its
  felt range (`feltRange`), so the AI that listens (ai/perception.js `hears`) hears it as it feels it:
  a tank on soil is felt ~200 m off (further on rock, less on sand), behind a hill or a wall, before
  it is seen.
- **The camera**: `cameraShake(w, p)` (0..0.6, from log₁₀(PPV / 0.3 mm/s)) into walk/walk.js's shake,
  beside the impacts' `shakeAt`.
- **Loose things** (`w.loose`): past 2 mm/s they rattle (`o.rattle`) and creep a few millimetres a
  second, a cup more than a crate; past 50 mm/s (a blast close by) they hop (`w.thrown`).
- **Dust**: shaken up round a heavy one on dry ground, and blown out from under a rotor (flakes into
  `w.debris`, drawn by render/debris.js).
- **The air** (`airShakeAt`, also inside sim/airAt.js `airAt`, so the leaves, the litter, the sand
  and the rain feel it): a rotor's wash, its induced velocity vi = √(m g / 2ρA) (~10 m/s for 5.2 t on
  an 8 m rotor) down under the disc and turned out along the ground in ground effect as a wall jet,
  1.4 vi (R/r) at the ground, ~0.25 r + 2 m thick, weaker the higher it hovers (e^(−h/2R)); a jet's
  wake, down and out from its path of the last three seconds, dying in about a second; a blast's air
  wave, Sadovsky's overpressure ΔP = 95/Z + 390/Z² + 1300/Z³ kPa (Z = r/W^⅓) and the wind behind the
  front by Rankine–Hugoniot, drawn over a few tenths of a second, then a little suck back.
- **A sonic boom** (a jet over 0.98 Mach, every 2 s): ~2 kPa under one at 100 m, ~70 Pa at 10 km
  (∝ h^−¾); windows within the carpet rattle (`W.rattle`, past 50 Pa), a pane breaks past 1.5 kPa
  (sim/windows.js `breakPane`); the two cracks and the windows' rattle in audio/sound.js (`plant`,
  kind `'boom'`).
- **Over water**: a rotor's wash within four rotor radii of the water blows a ring of spray just
  beyond the disc (`w.shake.fx` `'wash'`), ripples running out (`w.splashRings`) and white water under
  it (`w.splashFoam`); a jet under 30 m over it leaves a trail of spray.
- **In the water** (a blast whose point is in or a little over water: the sea or a pond's voxels):
  the dome (the surface lifted white, radius ~1.6 W^⅓ + 0.6 depth), then the plume (~9 W^¼ m, a
  little later the deeper it was), two rings (a long one, λ ~ 4 W^¼, that runs on to the shore, and a
  short steep one), the foam, the whump (audio: the cetaceans' splash sound); the fish within ~6 W^⅓
  stunned (sim/fishSchool.js: still, drifting up for 4–60 s by how near), the schools round it
  scattered; and the waves sent at the shore (16 ways out to where the water ends, arriving at the
  long ring's group speed): foam and spray thrown up the beach there (`'blastSurge'` events).
- **Cost**: quiet, every sampler returns at its first line (~40 ns a call, measured in the test);
  busy (a tank and a rotor) ~200 ns a sample; `stepShake` gathers ten times a second, nothing per voxel.

## Earthquakes and meteor strikes (sim/quake.js, sim/meteors.js; PLAN3 CZ)

Nature's forces start from a Story action (an edge's `action`: story/runner.js), the editor
(⛰ Terrain → 🌋 Nature's forces, where the view looks) or `natureAction(sim, { … })`
([sim/nature.js](../../src/sim/nature.js)); their state is `w.nature`, stepped every simulation step
and costing nothing while none is on. The ground's columns they change go through
[sim/groundEdit.js](../../src/sim/groundEdit.js): the terrain is a shell of voxels, so a column lowered
gets its shell laid again under its foot (no hole ever opens through the ground), a raised one grows.

**An earthquake** `{ earthquake: { magnitude, epicentre: [x, z], depth (km), duration, undersea } }`:

- **The ground motion** is a source in the vibration field (sim/shake.js `QUAKE`, `quakePgv`): the
  peak ground velocity on rock log10 PGV (cm/s) = 0.73·M − 1.6·log10 R − 1.4 (R the hypocentral
  distance, km: the form of Joyner and Boore's strong-motion relations; ~14 cm/s at 14 km from an M 6,
  ~70 from an M 7), times the ground's amplification (rock 0.8, gravel 1, soil 1.4, sand 1.7, mud 2),
  its intensity by Wald et al. 1999 (MMI = 3.47·log10 PGV + 2.35: VI ≈ 11 cm/s, VIII ≈ 43). Its waves
  arrive by distance (the P waves at R / 6 km/s, a quarter of the shaking; the S waves at R / 3.5, the
  strong phase of 2.5·10^(0.33(M−4)) s: ~11 s for an M 6, ~24 for an M 7, then dying away). Through
  the field everything that already feels vibration feels it: `groundShakeAt` (kind `'quake'`), the
  camera (walk/walk.js; the orbit camera: render/natureFx.js), the grass and the trees trembling
  (`shakeView`), loose things rattling and hopping past 50 mm/s, the AI's rumble.
- **Fissures** (MMI ≥ 7.6): wandering cracks across the ground, square to the line to the epicentre,
  a voxel or two wide (wider in their middle), 0.4–3 m deep by the intensity, opening along their
  length through the strong phase; dust where they break.
- **Landslides** (MMI ≥ 6): loose ground stands on a slope up to its static angle (its repose, tan φ:
  sand 0.6, soil 0.75, gravel 0.8, plus its cohesion and roots: soil +0.6, turf +0.9). Shaken at a
  peak acceleration k_h (g, ≈ PGV / 100 cm/s, at most 0.8) it holds only the pseudo-static slope
  (tan φ − k_h) / (1 + k_h·tan φ); a steeper column (measured over two columns, the voxel ground's
  terraces smoothed; never one gentler than 37°: a shaken slope moves a limited way, Newmark's
  block, not until it lies flat) sheds its top voxel downhill, a step or two, by how much it is
  over, only onto ground (not into a pond, onto a roof or a car). Trees, cars and boats are not
  cracked: they are shaken.
- **Buildings**: each built voxel (not ground, plants or water) cracks while the shaking at it is over
  what its material stands (`SEISMIC`, cm/s: plaster 18, brick 28, stone 32, concrete 60, timber
  85, steel 160), faster the more (`w.crack`); cracked through, brittle stuff crumbles out as a
  fragment and the rest breaks loose (F_FALLING) for the support check to bring down what it held. A
  part coming down while the ground shakes topples out (thrown by the sway at its height, further the
  higher), not cell by cell where it stood. Windows' panes break past 22 cm/s. An eighth of the
  solids is looked at a pass (each voxel every 2 s), four passes a second.
- **People** (`w.enemies`): past V a shout; past VI they stumble (a stagger, sim/impact.js
  `knockBack`), past VIII they fall; indoors (something over their heads) they take cover while it
  shakes (`e.coverQuake`), then run out to open ground (`e.refuge`, ai/enemies.js runs them there:
  the same for the tsunami's high ground and the tornado's way out).
- **Aftershocks**: Båth's law (the largest ~1.2 under the main shock), Gutenberg–Richter below it,
  up to six, their times spread as Omori's 1/t over the next 15–240 s.
- **Under the sea** (its epicentre over the sea, or `undersea`): an M 6.5 or more raises a tsunami
  (sim/tsunami.js: weather-sky-water.md), its height 1.5·10^(0.5(M−7)) m.

**A meteor strike** `{ meteor: { at, size (m), speed (km/s at the ground), angle, heading } }`: a
stony-iron body (5000 kg/m³) that reaches the ground slowed to a few km/s, E = ½·m·v² (a 0.5 m one at
3 km/s: 1.5 GJ, ~320 kg of TNT). Its fireball comes down over 2.6 s from 1.6 km up (drawn by
render/natureFx.js), then:

- **the crater**: a simple bowl of radius cbrt(E / 4.6 MJ) m (as sim/explosions.js digs: ~7 m for
  the 0.5 m body), 0.35 of it deep; a share of what it digs (45 %) thrown out as ejecta (fragments
  flying out and up at √(g·R)·(1..1.9), landing round it), the rest heaped into a raised rim (highest
  at its edge, ~0.12 R); the bowl's floor glowing hot and charred;
- **the blast** (sim/explosions.js `explode`, at a radius of about twice the crater's: its fireball,
  flash, what it throws, lights and breaks), its waves through the ground and the air at its own
  energy (sim/shake.js `shakeBlast`), people round it knocked down (sim/impact.js `shockwave`);
- **fires** lit round it (six spots 1.1–2.6 R out: the grass and the trees catch).

A shower `{ meteorShower: { duration, rate, strikes } }` and a comet `{ comet: { az, alt, tail } }`
are in weather-sky-water.md (the night sky).

- **Cost**: nothing without them. A quake: the columns (a quarter a pass) and an eighth of the solids
  four times a second, ~2–15 ms a pass in the test worlds (node); a strike's crater once.
- **Tests**: [test/quake.test.js](../../test/quake.test.js) (the shaking by magnitude, distance and
  ground, arriving late, dying away; fissures and slides, none from a weak far one; a brick tower
  down and a steel one standing; aftershocks; people stumbling, taking cover, running out),
  [test/nature.test.js](../../test/nature.test.js) (a meteor's crater, rim, ejecta, blast and fires;
  the Story's actions).

## Bullets: ricochet, penetration, embedding (sim/ballistics.js; PLAN3 BN)

Every rifle, pistol, machine-gun and carbine round (yours, the soldiers', the helicopter gunners',
the range's firing points: `sim/wounds.js shoot`, hitscan) that meets a voxel is decided by the
stuff it meets, the angle and its speed, with a simple physical model rather than a dice roll:

- **The stuff** (`ballisticClass`): steel, metal (aluminium, copper, brass), concrete, stone,
  brick (and plaster), wood, glass, earth, sand, water, flesh, soft. Each has a critical grazing
  angle θc at 900 m/s (steel 22°, stone 14°, metal 14°, concrete 12°, brick 9°, water 7°, earth
  6°, sand 5°, wood 3°, glass none), scaled by (900/v)^0.3 (a pistol round glances off steel at
  ~30°); a resistance R (J per metre of path for a rifle-calibre round: steel 2.4·10⁵, metal 8·10⁴,
  stone 5·10⁴, concrete 3.5·10⁴, brick 2.2·10⁴, sand 7·10³, wood and flesh 5·10³, earth and water
  3.5·10³, glass 600); what a ricochet keeps of its speed, how flat it leaves, its scatter cone.
- **Ricochet**: below θc it glances (the chance falls smoothly from 1 to 0 over ~±10% of θc: well
  under always, well over never). It keeps `keep·(1 − 0.4 θ/θc)` of its speed, leaves at `out`
  times its angle (off steel flatter, off earth steeper), in a cone, tumbling. It **flies on as a
  live round** (`shoot` again from the face, `seg` +1, at most 3 surfaces): it can hit anyone, the
  shooter and his own side included (it does not know whose it is), with its damage scaled by
  what it has left (× 1.3 tumbling; a plate or a helmet stops a round with less than half its
  energy as a pistol round); a ricochet that hits you is `w.playerHits` with `ricochet`, `dmgK`.
  The tumbling round goes at most ~150 m on.
- **Penetration**: above θc it spends its energy along its way in (`layerAlong`: the voxels from
  the face, a part-full voxel by its fill, up to 1.2 m): out the back with E − ΣR·len, at
  v·√(E_out/E), a little off its line, then on as a live round (a 20 cm pine board lets a rifle
  round through at ~600 m/s into whatever is behind). A ragged exit: its own `bulletImpact`
  (`outcome: 'exit'`) and a hole on the back face. Not enough: **embedded** at E/R.
- **Glass** breaks (the pane falls, as before) and the round goes on through.
- **Water** (the sea, or water voxels anywhere): a flat round skips off it, a steeper one goes in
  and loses its energy within ~0.5 m (what it reaches under the water it reaches with what is
  left, and strikes no spark there).
- **The face as it lies**: a turned plate is a staircase of voxel faces, so the normal used is a
  plane fitted to the struck object's voxels round the point (`surfaceNormal`: the direction they
  vary least in, 3 cells round, the same owner only), and `raySolid` steps voxel by voxel (a 3-D
  DDA: the face it truly went in by).
- **Damage by energy**: what the round gave up chips the voxels it went into (`w.crack` += E / (toll ·
  voxel volume): concrete 2.6·10⁷ J/m³, ~15 rifle rounds on one 10 cm block, brick fewer, stone
  and wood more; steel dents and never breaks to a rifle; the anchored ground never); at 1 the
  block breaks out and falls (as a broken pane does).
- **The marks** (`world.decals`, drawn by render/blood.js): a ricochet's bright scar, a dent in
  steel (dark middle, bright ring), a pit in masonry with its chipped ring, a hole in wood with
  splinters round it.
- **What flies out** (`impactFx`: counts on the `bulletImpact` event, scaled with √(E/1750 J);
  `render/impactFx.js` draws them): sparks off steel (16–24 short-lived hot streaks under gravity,
  yellow-white cooling to orange) and a bright spot; off concrete and stone a dust puff, chips and
  a few sparks off the hard aggregate; splinters off wood (more out of the back); a spurt of dirt
  off earth and sand; a column of drops and mist off water; glittering shards off glass. None off
  wood, earth, glass or water. One particle pool, two draw calls (the hot ones added, the rest
  blended), each particle a quad its vertex shader stretches along its motion or turns to the eye;
  the CPU steps them and writes their ends.
- **The sound** (`audio/physics.js bulletStrike`, `ricochetWhine`; `audio/sound.js bulletImpact`,
  `whine`): steel pings and clangs (a ricochet rings higher and longer), concrete and stone crack
  and patter, brick cracks duller, wood thuds with its fibres' crack, earth and sand thump, water
  plops, glass shatters. A ricochet's whine: the tumbling round's tone (1.5–3.8 kHz, by its speed)
  through the Doppler curve of its way past you (f/(1 − v_r/c), clamped at 0.6 c: up as it comes,
  sliding down as it passes), wobbling at the tumble's rate.
- **Hail** (`sim/ballistics.js hailstone`, `hailStrike`; PLAN3 BQ): ice as the projectile, at its
  terminal velocity by its size (9 m/s for a pea, ~28 for a golf ball, 40 for 10 cm), blunt: under
  a stuff's threshold it bounces, over it glass breaks, tiles crack, metal dents, thin wood splits,
  leaves are shredded; masonry never. See [Hail](weather-sky-water.md#hail-simhailjs-plan3-bq).
- **The soldiers know**: a ricochet's crack past a man is a round at him whoever fired it (his
  `shotAt`, with `ricochet`: ai/evade.js takes cover); before he fires, `ricochetRisk` (the face
  his round would meet, the chance it glances, its likely way off it) holds his fire when it would
  go past one of his own men (`e.holdFire = { why: 'ricochet' }`).
- **The range** (`?scenario=ricochet`; models/rangeTarget.js, models/gunRest.js, sim/gunRest.js):
  steel plates edge-on and square, a concrete slab and a long concrete wall at a graze, a pine
  board before sandbags, a pane on a post, a water trough, a concrete backstop; a rifle on a rest
  fires at each in turn every 0.7 s.
- **Cost** (node): 0.14–0.5 ms a shot on the range with its continuations (the face's fit is ~340
  voxel lookups, the way in up to 60); 200 strikes' particles at once (~5,000) step and write in
  0.65–2.6 ms a frame on the CPU (the machine shared with other agents), two draw calls.
- test/ballistics.test.js.

### A bullet's flight: drop, drift and the bullet cam (sim/bulletFlight.js, sim/camRound.js; PLAN3 CV)

- **The flight** ([sim/bulletFlight.js](../../src/sim/bulletFlight.js)): drag a = −k·|v − wind|·(v − wind)
  with k = ρ·C_d(M)·π / (8·BC), the BC a G1 one in kg/m² (lb/in² × 703: the 5.56 mm 0.27, the marksman's
  7.62 mm match round 0.45, the MG's 0.40, the pistol's 0.15) and C_d the G1 standard projectile's at
  its Mach number (sim/projectiles.js, the one flight: PLAN3 EF; it was ~0.5 above the speed of sound,
  ~0.25 below it); gravity; the weather's wind (windSpeed, windDir: towards). The marksman's round
  leaves at 830 m/s, keeps ~530 m/s at 500 m and falls ~2.4 m below its bore line there; 5 m/s of
  crosswind pushes it ~0.25 m aside at 300 m. The rifle is **zeroed** (100 m; the sight 6 cm over the
  bore): `holdAt(range)` is how far the round lands above or below the point aimed at.
- **The hitscan stays**: your shots past 100 m go along `chordDir`, the line from the muzzle to where
  the curved round is at the range of what the sight is on; a long shot lands low and downwind unless
  you hold over by the scope's mil-dots (1 mrad: 10 cm at 100 m).
- **The bullet cam** ([sim/camRound.js](../../src/sim/camRound.js)): a round seen in flight: where the
  hitscan would end is found first (`probeShot`: the first man by his hit zones or wall on the line,
  as `shoot` looks for them, without its effects), the flight is flown to it and bent so it arrives
  exactly there, and the shot is fired for real when it arrives (the same muzzle, direction and
  options): the hit is the hitscan's, and the man it hits is hit when the round reaches him. The
  follow camera rides it slowed (cinema/followCam.js): 0.2 m behind it, 3.5 cm up and 5.5 cm to its
  right, so it is seen in three-quarter with its trail across the picture, and put again on the round
  after the world steps (main.js, `reframe`: slowed to × 0.03 a rifle round still goes 0.4 m a frame
  at 60 fps; placed before the step, it was out of the picture ahead and only its trail was seen, a
  thin vertical line). It is drawn (render/brass.js) as a jacketed spitzer of its calibre (5.56, 7.62
  or 9 mm: `ROUND_SIZE`), along its flight, with a faint additive trail behind it. A soldier's round
  followed (Shift+F7, the snipers' shots) that hits you hurts you as his hitscan would have.
- **A suppressor** (ai/attachments.js): `shoot(..., { suppressed, dB, velK })`: the report's
  loudness 27 dB down (ai/perception.js: heard over ~60 % of the range), the round 2 % slower, the
  `shot` event marked `suppressed` (audio/sound.js: the report a dull cough at ~5 % of the gain, the
  supersonic crack still there; your own shot likewise).

### Cases and magazines as things (sim/brass.js)

- **Spent cases** ([sim/brass.js](../../src/sim/brass.js) `ejectCase`): out of the port ~45 cm behind
  the muzzle, 1.8–3.2 m/s to the right, 1.5–2.5 up, a little back, spinning; small rigid bodies
  (5.56 mm 45 × 9.6 mm, 7.62 mm 51 × 12 mm, 9 mm, a red 12-gauge shell) under gravity, bounced off
  the voxels (kept: 0.42 of the speed off a hard floor, 0.12 off soil; the impact's friction μ·(1 + e)
  of the speed it came down at, μ 0.28 hard, 0.6 soft), a wall turning them back, rolling across
  their axis, then lying. A landing faster than 0.7 m/s ticks: a `brassTick` event (audio/sound.js
  plays brass on what it hit, or a steel magazine's knock). They land on the voxel column's top
  (`floorBelow`: the column swept from where it was to where it goes, so a long sim step cannot carry
  a case through a thin floor, a roof's slab or the one row of ground; under an open bottom row, the
  ground layer's top, as the walk's floor). Before, a fast case stepped through the ground row and
  lay on y 0, under the drawn ground, and was not seen.
- **Dropped magazines** (`dropMag`): the empty one out of a reload (yours, the AI's: `host.magDrop`),
  falling, knocking once or twice, lying flat on its side (drawn so: its length along the ground, its
  thin side down; it was drawn with its depth standing up from a centre half its width up, most of it
  under the ground); with rounds left one can be picked up (`pickUpMag`,
  E: the same gun's, or the same family's: the rifle's and the carbine's 5.56).
- **Bounded and cheap**: cases and magazines are capped by tier (render/brass.js `BRASS_CAP`: 24 on
  lowest … 320 on ultra; magazines 4 … 32), the oldest removed first; `stepBrass` does nothing while
  all lie still (`awake` 0), and the instanced meshes (one for the cases, one for the magazines) are
  rewritten only when something changed (`ver`).
- test/weaponState.test.js, test/attachments.test.js, test/followCam.test.js.

## Sound from physics

The sounds are synthesised, not recorded, and take their parameters from the state of their
source (`audio/physics.js`, used by `audio/sound.js`):

- **Struck solids** (modal synthesis): each body rings at modes set by its material's stiffness
  and density (c = √(E/ρ)) and its size and shape (flexural f ∝ c·t/L², solid f = c/2L: bigger
  is lower, stiffer is higher), each decaying with the material's loss factor (τ = 1/(π f η):
  steel clangs for seconds, wood knocks, flesh only thuds). The contact time decides how high
  they are excited (hard on hard: bright). The level is 10·log10 of the radiated energy (a share
  of the impact's, by material). Glass and ice shatter into ringing shards, water splashes with
  bubbles at their Minnaert frequency (3.3 kHz at 1 mm), a very big impact adds a ground boom.
  Mechanical and acoustic properties per material: `sim/materials.js mechanics()` (also flesh,
  scales, feathers, a ceramic plate, kevlar, ice).
- **Fire**, per burning region of the simulation (`sim/fireAudio.js`, gathered in the solid pass
  only while the sound runs): the roar is turbulent combustion noise (~2·10⁻⁶ of the heat
  release, louder in wind), its spectrum peaking at ~160/√D Hz (a bigger fire rumbles lower),
  puffing at 1.5/√D Hz; the crackle is a pulse train per material whose rate comes from its
  moisture (steam pockets bursting: most at ~20 %, less when soaked), resin (pine pops more than
  oak) and grain (grass crackles fast and small, logs seldom and loud); paper flutters, books
  smoulder quietly, plastics and fuels whoosh; water on hot surfaces hisses by the steam made;
  metals tick as they heat and cool (thermal expansion); a region flaring up all at once whoomps.
- **Flows**: the jet engine from its thrust (exhaust velocity, Lighthill's V⁸, Strouhal 0.2, the
  turbine whine from the spool speed), a breach in the hull from the pressure across it, a gas
  leak from its mass flow, wind (Aeolian tones), rain (drop rate, bubbles), the dragon's and the
  phoenix's wings from their area and beat, gunshots from the cartridge's energy, explosions
  from theirs.
- **Propagation**: inverse-square, the air absorbing the highs with distance, the speed of sound
  (a far crash comes late and dull), muffled through walls (line of sight) and under water.
- **CPU**: at most 28 one-shots at a time (a quiet one is dropped for a louder), three fire voices
  (the loudest regions, the rest merged), less detail with distance.

**Gunfire, rounds and what they hit.** Every shot is a `shot` event (`sim/wounds.js shoot`):
muzzle, where the round ended, weapon, its speed and energy (`BALLISTICS`: rifle 910 m/s, MG
850, shotgun 400, a subsonic 9 mm 330).
- **The report** of every other gun is placed where it was fired: by its energy, late and dull
  from far. Your own shots are played by the walk-through.
- **A round past you** (`audio/physics.js bulletPass`):
  - **Supersonic**: its crack, the Mach cone sweeping over you (at (t + d/tan θ)/v, sin θ = c/v),
    which comes before the report from the muzzle, louder the nearer it passes (an N-wave, ~d^−¾).
  - **Subsonic**: a whizz falling in pitch, heard only within a few metres.
- **What it hits and ricochets**: by the stuff, the angle and the speed: see [Bullets](#bullets-ricochet-penetration-embedding-simballisticsjs-plan3-bn)
  (steel pings and clangs, concrete cracks, wood thuds; a ricochet's Doppler whine past you).
- **Rounds into people**: a smack, or the knock and ring of a plate that stops it. The knife and
  the fists have impact sounds too.
- **Glass**: a breaking pane throws glinting shards (`render/shards.js`) that tinkle as they land.
- **Blasts** scorch the ground and the walls next to them (`scorch` decals).
- **The sea's and the ship's voices** (`audio/seaVoices.js`; PLAN3 BN): gulls (falling nasal
  calls), timbers creaking (stick-slip pulses), beds of wind, gale, sea, harbour, surf, rain and
  storm (looped noise through a band, swelling), thunder (a crack near, a long low roll), a
  broadside (booms rippling down her side), the capstan's pawls (`capstanPawl` events from
  src/ship/frigateWorld.js: a clack per tooth), the **chanty** ("Drunken Sailor", traditional:
  the men in unison through an "ah"'s formants) and the **fiddle** (a bowed saw with vibrato)
  while the fiddler stands on the capstan's head and the men heave (its tempo follows the
  capstan's rate), the **kraken** (`krakenEvent`: a sub-bass voice of 25–90 Hz through broad
  formants, growling, its breath and the sea churning; a roar surfacing, a groan gripping and
  dragging, a shriek hurt; the timbers it cracks; a groan every 6–14 s while it holds a ship).
- **The intro movie** (`audio/introSound.js`, played by src/intro/introPlayer.js in its own
  context): each beat's ambience (`INTRO_AMBIENCE`: the harbour with gulls, creaking and ropes at
  the dock; sea and wind and the pawls sailing out; storm, gale, rain and thunder at night; the
  sea, the distant guns and the gale with the pirates; the storm and the kraken's groans; the
  surf at Wreck Point and in the morning, gulls again), crossfaded at the cuts; what happens in
  the place it films (its guns, the kraken's events, lightning, round shot striking); a voice's
  babble under each line of the dialogue (syllables at the speaker's pitch through vowel
  formants: no recorded speech). Started by the click that plays it; a browser that starts it
  suspended is resumed by the first key or click.

### Wooden floors creak

(sim/boards.js, audio/footsteps.js `creakVoice`, audio/sound.js `creak`; PLAN3 CD.) The wood a floor
is laid of creaks (wood, oak, pine, willow, planks, parquet; not bark, steel decks, stone or earth).
Each board (1.6 m along the run, 0.2 m wide; `w.boardAxis`) has its own character from where it lies:
age, loose (12 % of them) or nailed, its pitch and ring, a nail's squeak (`setBoard` places a known
loose board). Wet boards swell tight and go quieter, frozen ones creak sharper with a tick. The step
(crawl, sneak, walk, run, sprint, land, shift) and the weight set the chance and the level: sneaking
is quieter and rarer, never silent; a loose board creaks every step at a walk, the same voice each
time, heard 2–3× further than a sneaking step. A man who felt a board give (`m.knownBoards`) treads
its nailed edge the next time.

Wired to the soldiers' footfalls and weight shifts, the player's steps, landings and rolls; heard as a
'creak' noise by the guards and squads (a guard goes to look at a loose board a sneaking man stepped
on). The voice is a stick-slip sawtooth through the board's ring, by the tier (`creakDetail` 0–3,
`creakVoices` 2–8). ~2 µs a step on wood.

### The scene's sound: one owner, its ambience from what is in it, the blades (PLAN3 DX)

**The audit** (before): the walk-through's SoundScape (audio/sound.js, and over it the car, boat and
helicopter voices, the sea, the forest, the smithy, the cues) lived and died with the walk; the radio
(audio/radio.js: its own context for the squelch, and the browser's speech synthesis for the voices
and shouts) and the intro's (audio/introSound.js) had their own; nothing knew what was playing. Leaving
a scene stopped the SoundScape only if you were walking, never the radio's context nor the speech: the
squads' queued shouts and radio voices went on into the next scene (the arena's "Alpha, no response"
still speaking in the climbing gym two minutes later). Nothing held the sound when the page was
hidden or the showcase paused the world. And the arena sounded military: its knights shouted a fire
team's drill ("Moving!", "Covering!") and called on the radio, because `periodMan` read only an
`outfit` the archetypes do not set on the man; the walk-through gave you a firefighter's breathing set
there; the swords made one stock steel-on-flesh knock and no swing.

- **One owner** (audio/sceneSound.js, the page's `sceneSound`): `context(ctx, name, { close })` wraps a
  context's source makers (buffer sources, oscillators, constant sources) so each source it starts is
  kept till its `ended`; `own(name, { dispose })` for things with an end of their own (the SoundScape,
  the intro's sound); `speak(u)` for speech. `leave(why)` (main.js `load`: another scene, a restart,
  Play stopped through the editor's restart; the page's teardown): every live source stopped and
  disconnected, the owned things disposed, the scene's contexts closed (the radio's kept, silent, for
  the next scene), the speech cancelled; returns its counts. `hold(why)`/`release()`: the page hidden
  (visibilitychange) or the world held still (main.js `pausePage`, the showcase's grid): the contexts
  suspended, the speech cancelled, back on release. `info()` (`window.fire.sceneSound.info()`): the
  scene, the sources playing, the contexts, the owned, the last leave: the audio log of the checks.
- **The ambience from what is in the scene** (audio/ambience.js `sceneAmbience(w, o)`): guns (a man
  with a firearm, a mounted gun, your own), radios (a man with a working set), engines (cars,
  helicopters, motor boats, trains, the terminal), period (every man of a time before radio, or the
  place's era), outdoors, birds (outdoors, by day, something growing underfoot or trees, nothing fired
  for 25 s, no songbirds of its own, not in rain or a gale), the people near (a street's agents, the
  civilians round you). The walk's sound state carries it (every 2 s); the SoundScape sings a bird's
  song now and then from 12–32 m round you (the forest's songbird voices: audio/forestSounds.js) and
  murmurs a crowd's voices in front of you (the feast's chatter voice, by how many). `sceneKit(w)`:
  'civilian' where every man is of a time before radio (main.js's walk hook: no breathing set, no
  helmet lamp in the arena, the dojo yard, the 1780s docks). Gunfire, radio and engines already come
  only from what fires, keys a set or runs: what was wrong was the knights' radio and drill calls
  (ai/comms.js `periodMan` by the archetype too; `periodShout`: the fire team's drill not shouted, a
  call for help or a charge in his words) and the firefighter's kit. A shout is not repeated within
  5 s nor queued behind a voice still waiting (radio.js `shoutSay`).
- **The insects** (audio/insectSounds.js; PLAN3 FC): sim/insects.js sends `insectBuzz` four times a
  second for the nearest only (two bees in the air within 5 m, a hive within 14, a host's flies within 9;
  four at most), each a short burst through SoundScape `place` that runs into the next: a bee a saw at
  ~230 Hz through a band, its pitch wavering as it turns (a bumblebee ~150 Hz, softer; a guard 15 %
  higher, louder); a hive three detuned voices and a breath of noise by how many (higher, 1.6× louder
  roused); the flies two or three glides round 175–215 Hz by how many are in the air (sitting ones are
  silent); `sting` a short rising zip.
- **The blades** (audio/blades.js, pure numbers; `BLADES`: a longsword 0.95 m, a katana 0.72 m, a knife,
  a sabre, a machete, a spear's shaft):
  - the swing (`swingWhoosh`): vortices shed off the blade at the Strouhal frequency f = 0.2·v/d (d its
    thickness across the flow: a longsword's cut at 15 m/s ≈ 500 Hz at the tip), a band swept up from
    the hilt's to the tip's speed and down; its power a compact dipole's, ∝ ρv⁶Ld/c³ (+60 dB a decade of
    speed): a fast cut a loud whoosh, a slow one a breath. ai/soldier.js `swordFight`/`knifeFight` call
    the host's `swing` as the cut starts; the event's delay puts its peak on the blow; SoundScape
    `swish` plays it;
  - the blow (`targetOf`, `bladeHit`): what the edge meets (a parry: the other blade; a thrust: a
    knight's plate, a samurai's lamellar, a shield; a cut: where the armour is not, flesh) as an impact's
    fields for audio/physics.js `impactSound`: the material pair, the shapes (the blade a bar ringing
    across its width, edge to edge: 260 Hz, 0.7, 1.4, 2.3 kHz for a longsword; a plate on its padding
    damped; lamellar scales; oak), the effective mass at the centre of percussion, the edge's speed and
    its small contact (bright on metal). Blade on blade rings for seconds and binds: the scrape
    (`bladeScrape`: a rough band as long as the slide over its speed, brighter the faster, the blade's
    own partials under it; SoundScape `scrape`); a thrust on plate clangs, and what gets between the
    plates thuds after it; flesh is a dull thud. sim/simulation.js `slash` sends them; SoundScape
    `impact` now passes an event's `shapes`, `thick` and `damp` on to `impactSound`.

The orbit view still has no sound of its own (the radio and the shouts excepted): the swords are heard
walking (Play › Walk through).

### The vehicles heard: one pool, one engine voice (audio/vehicleVoices.js; PLAN3 EH)

The cars, the boats and the helicopters were three near-copies of one pool (audio/carVoices.js,
boatVoices.js, heliVoices.js: the nearest N, the HRTF panner, the air's low-pass, the Doppler, the
one-shots, 276/235/213 lines, each its own cap 4/3/3 on top of the SoundScape's 28 one-shots). Now
one pool, **`VehicleVoices`** (the SoundScape's `vehicleVoices`, disposed by its stop; every source on
its context, which the scene's sound owner tracks), with a **kind** per vehicle (`CAR_VOICE`,
`BOAT_VOICE`, `HELI_VOICE` in the old files: `params(x, listener)` from audio/carSound.js, boatSound.js,
heliSound.js; `make(B, V)` its layers with the voice's builder `B` (`gain`, `filter`, `noise`, `osc`
with a pulse wave's shape); `set(V, P, at)`; `sfx`, `pos`, `max`, `tau`, `levelK`, `airQ`):

| call | what |
|---|---|
| `new VehicleVoices(scape, { max })` `.kind(name, K)` | the pool and its kinds |
| `update(name, items, listener)` | a kind's vehicles heard: the loudest of the kind (its `max`), then the loudest across every kind updated in the last second (`MAX_VEHICLE_VOICES` = 8: one budget where it was 4 + 3 + 3); the rest fade out over ~2 s and are let go; new `sfx` one-shots played (place / noiseTo / impact) |
| `of(name)`, `clear(name?)`, `dispose()` | the voices of a kind; let go |
| `engineVoice(B, V, o)`, `setEngine(V, E, at, o)` | **one engine voice**: a pulse train at the firing frequency through the exhaust's low-pass (opening with the load), the crank's order under it (the rumble), the intake's hiss; `E { on, fire, cutoff, gain, crank, rumble, intake }` from the kind's parameters |
| `ENGINES` | its per-vehicle parameters: `car` (the petrol four: a sharp pulse, odd orders stronger, Q 1.4, rumble and intake) and `outboard` (a twin: a blunter pulse, Q 1.2, no crank's rumble); their response times |
| `firingHz(rpm, cyl, strokes)` | rpm / 60 × cylinders / 2 (× cylinders for a two-stroke): carSound's and boatSound's copies re-export it |

The car keeps its rattle (a diesel's, on the engine's pulse), starter, tyres, wind, brakes, horn and
electric drive; the boat its gears' whine, cavitation, water, line and sail; the helicopter its rotor,
tail rotor and turbine (a turbine is not a piston engine: its whine stays its own). test/smallMerges.test.js:
the budget across two kinds, the engine voice's parameters, the boat's and the helicopter's voices
built by the same pool, every source stopped on clear; test/heliSound.test.js through the pool.

## Floating: Archimedes (boats, the carrier)

`sim/buoyancy.js` floats a rigid hull. The hull is a shape (keel line, sheer line, the
half-breadth at every height of every station: a box, a rowing boat with a transom and a fine
stem, a big ship), sampled once into ~1800 cells (the carrier ~11 000), each holding the volume
of the envelope there and how much of it is the open inside of the boat. The planking's volume
comes out at its surface × thickness × density (× a factor for frames, thwarts, gunwale): a
4.3 m clinker boat of larch weighs ~125 kg, an aluminium one ~95 kg, GRP ~135 kg.

Each step, in its pose on the water as it is there (still, or the waves of the weather: the
same spectrum `render/ocean.js` draws, `waveSpectrum`; in the app the very waves drawn):

- **buoyancy** ρ_w·g·V_submerged, each cell's share where the cell is (their sum acts at the
  centre of buoyancy); ρ_w 1025 kg/m³ on the sea, 1000 on a pond or a lake;
- **weight** m·g of the hull, the load and the people at the centre of mass, and of the water
  aboard where it has sloshed to (below);
- heave, roll and pitch as a rigid body with the water's **added mass** (heave ≈ ½·ρ·π/8·B²·L,
  going with the square of the breadth still wetted as it lifts clear: thrown off a crest it
  flies and falls freely) and **damping** on its motion *through the water* (the water's own
  rise, fall and tilt under it taken off: a boat rising with a crest is not held back as if the
  sea stood still): making waves (ζ 0.25 heave, 0.08 roll, 0.3 pitch), quadratic drag, and in
  roll the viscous drag of its bilges, its keel and its side (`rollDrag`, Ikeda's terms); the
  wind heeling it (½·ρ_a·C_d·A·U², its arm as cos²φ: the side it sees shrinks as it heels;
  coming up over its first ~2 s afloat, as the waves do: it was placed at rest). Placed on a sea,
  it is seated on the waves where it lies (their height, and for a boat their slope).

**The righting arm** is the hull's real shape, not a metacentric guess: each cell's share under
the water is that of the band of its height the hull fills (its bilge, its floor), so at the
7 layers a boat is sampled in (a 6 m launch floats in less than one) its GM comes out as at 40
(~0.75 m: KB + BM − KG), and at any heel the centre of buoyancy is the submerged volume's.
**Water aboard** (holes, the gunwale, green water off the waves, rain) lies where it would at rest
in the pose, the static **free-surface effect** (GM less ρ_w·i_fs/Δ, i_fs the surface's second
moment about its own centre line: test/boatStability.test.js checks it on a box), but gets there
**sloshing**: its centre a damped oscillator after that place, ω² = (π g/b)·tanh(π h/b) across a
surface b wide over water h deep (~4–6 s with a few cm in a 2 m boat), ζ 0.35 (frames, floorboards,
legs). Rolling faster than it sloshes, it lags and runs against the roll: it damps it, as an
anti-roll tank does. Its weight bears as m·(g + a) (none as they fall together). Over the gunwale
it runs both ways, from the higher level to the lower (a drowned weir past it), so a swamped boat
fills to the sea's level and no more, and one rolled onto its side pours its water out.
**Buoyancy tanks** (`flotation`) are where a launch's are: along its sides under the benches and
in its ends, over the floor: swamped, it floats level on them, awash; capsized, it comes back up.
A 6 m open launch (two aboard) lies out a 14 m/s sea beam on with 300 l in it, or with 0.9 m³
poured in over 90 s; flooded to ~15 cm under its gunwale it swamps and goes over; in a breaking
20 m/s gale beam on the breakers roll it over, never in the first seconds (~10–65 s: the hull
spray breaks most crests on it at full height, 0.5–2 m³ aboard each), head to the sea it rides it
out (test/boatStability.test.js). The waves' blows and the green water that comes aboard are
sim/hullSpray.js's: [On what floats](weather-sky-water.md#on-what-floats-boats-a-man-in-the-surf-the-debris).

**Her people in a seaway** (sim/boatSeaway.js `stepSeaway`, each step from sim/boats.js
`stepDrift`): the seas' danger to her (`seaDanger`: their Hs against her beam, from 0.8 to 1.6 B,
more as more of them break). Past `SEAWAY.on` the one at the oars or the tiller (an AI) keeps her bow
within `SEAWAY.safe` (43°) of the seas (under power her stern too, running before it): on his way if
it lies inside, else on the edge nearest it; with nowhere to go he streams a sea anchor from the stem
(`f.drogue`: a 0.45 m² canvas cone, its drag against her drift at the bow, sim/boats.js) and lies to
it head to the seas (drifting ~0.85 m/s instead of ~2.8 beam on in 20 m/s); in again when the sea goes
down. The others brace (their weight out to 0.4 m to her high side as she rolls: drawn as the
`boatHike` lean, sim/boatCrew.js) and bail (4 l/s a man; alone, the rower ships his oars to bail
past 30 % of what she holds). Past 1.3 rad of roll she is over (`f.seaway.capsized`, a `capsize`
sound); back under 0.6 rad she is up again. In the 20 m/s gale beam on, the same launch lying ahull
(`f.seamanship = false`) goes over; with her crew at it, from the same seas, it rides them out
(test/boatStability.test.js).

| `makeBody` option | What it is |
|---|---|
| `hull` | the shape (`boxHull`, `rowBoatHull`, `shipHull`, or a spec through `hullFrom`), sampled by `sampleHull` (7 layers) |
| `material`, `loads` | the planking (`HULL_MATERIALS`) and the masses aboard `{ m, p }` |
| `flotation` | m³ of sealed buoyancy tanks (water cannot come in there) |
| `holes`, `windage` | holes in the planking; the area the wind heels |
| `rho` | the water's density (`RHO_SEA`, `RHO_FRESH`) |

`equilibrium(b)` → `{ Y, draft, roll, pitch, V, sinks }`; `stability(b)` → `{ GM, GZ, eq }`;
`placeAt`, `stepBody(b, dt, { level, t, waves })`; `waterAboard(b, pose)` (where the water lies, its
free surface), `rollDrag`, `SLOSH_ZETA`; in the world `stepFloats`, `initFloat`, `stampFloat`.

So the **draft** emerges where buoyancy carries the weight: an empty wooden rowing boat sits
~9 cm deep, ~12 cm with one aboard, ~15 cm with two, ~19 cm with four (2.5 % deeper in fresh
water). Pushed down it bobs back (heave period ~1.2 s) and settles. Heeled, the centre of
buoyancy moves to the low side, outside G while the metacentre is above it (GM = KB + BM − KG,
BM = I_waterplane/V): GM ~0.3–0.6 m, it rights itself in a few rolls. Water comes in through
**holes** below the waterline (Torricelli, Q = 0.62·A·√(2gΔh)) and **over the gunwale**
where it dips under (a weir, 1.77·d^1.5 per metre): it settles, the freeboard shrinks, the
inflow grows. Overloaded (2.5 t in a 4.3 m boat) it swamps and sinks; holed, an aluminium boat
goes down while a wooden one fills to the outside level and floats waterlogged on its planking,
as does an aluminium one with buoyancy tanks. In the world the boats' planking is voxels
(hidden, drawn by `render/floats.js` in their pose): where fire or a blast takes it away below
the waterline, that is a hole.

**Drifting and rowing** (`sim/boats.js`). A boat also surges, sways and yaws: the water drags
it towards the current where it is (a river's, a whirlpool's, `w.sea.current`, and the wind's
surface drift, ~3 % of the wind on the sea) with surge resistance ½·ρ·0.012·S·u² on its wetted
surface and side-on drag ½·ρ·1.0·L·T·u², its added mass, and the wind on its topsides. Moored
(params *moored*, *mooring*: a painter from its stem to a ring ahead of it) it swings on its
line; cast off it drifts, is kept off the shore, and finds the water's level and the bottom as
it goes. Walk up to one and press E (Shift+E for a boat with a destination): you sit at the
oars. W/S pull and back water, A/D turn (one oar pulls, the other backs), C casts off or makes
fast, E steps ashore. Each stroke (2 s, drive 42 %) pushes it at the rowlocks with up to 160 N an
oar: ~1.4 m/s. AI soldiers take seats with `boardSeat` / `leaveSeat`, and the one on the rowing
thwart rows it with `row` or `rowToward` (or `f.row.goal`); see the top of `sim/boats.js`.
A rifle round through its planking (the ray against the hull's shape in its pose) or a blast's
fragments hole it: below the waterline they let water in by Torricelli and it settles, swamps
and, with people aboard, sinks; above it they do nothing until it settles that deep.

**Its voxels go with it** (`sim/movingBody.js`, a generic moving voxel body; `stampFloat` in
`sim/buoyancy.js`). The hull, thwarts, floorboards and oars are kept in the boat's own frame
with their material state (temperature, fuel, char, moisture, burning, colour) and stamped into
the grid at its pose whenever it has moved half a voxel (at most ten times a second): the state
is read back from the grid, the old cells emptied, the voxels placed again (a voxel with no
room, rotated onto a neighbour, is held off the grid until the next pose). Turned against the
grid a voxel may land in two cells: it is still one voxel, so the gather takes what its copies
did since they were placed (the most any one was heated or dried, the most any one was cooled
or soaked: the copy in the flames is its surface), not their mean, and not just the first
copy's. Its planking is placed a little wider where it would leave joints for a liquid to get
through: on a pond all over; on the sea only where a liquid lies by it (petrol spilt in it, the
sea's own cells), so elsewhere a plank stays one cell thick and catches as it would at rest
(thickened all over, its copy behind the flames soaked up their heat, and a heaving or turned
boat did not catch from a fire in it). What lies loose inside its hull (a liquid other than
the water it floats in, ash, sand) goes with it, put back where it lay in it. So a boat set
alight at its berth and rowed away keeps burning where it is, one drifting off its berth takes
the burning petrol in its bottom along, one adrift catches from a fire where it drifts, and it
burns down to its waterline (what is under the water is quenched, its surface wet, and soaks
up water over about an hour: a plank that dips under a wave is not wet through); its burnt
planking lets the water in and leaves less shell to float on. A pond's water is pushed out of
its hull and closes in where it was. Limitations: the hot gas and flames over it stay where
they were as it moves (the fire makes new ones where it is); each restamp makes the world
rebuild its list of solids.

**The people aboard** (`sim/boatCrew.js`, drawn by `render/boatCrew.js` and, for the squads'
men, `render/enemies.js`) sit in their seats (their feet on the floorboards, tilted with the
boat) and do their seat's work, in step with the boat: the rower pulls (`boatRow`, its phase the
oars' stroke: catch, drive, recovery), paddlers paddle on their sides, the helmsman's hand
follows the tiller or the outboard's handle, a sailing crew hike out over the windward side (and
their weight really goes out: `hikeCrew` moves their loads, so the centre of mass, and that is
what rights it), passengers sit, aim and fire over the side. The model's *people aboard* are
drawn as boatmen; you are drawn whenever the camera is not at your eyes (V in the boat: from
outside).

**Kinds of boat.** The same hull and physics, driven differently (`sim/boats.js`, the model's
*kind*): the **outboard dinghy**'s motor spins up against its propeller's torque (rpm from the
throttle, idle ~950 rpm; thrust 130 N a kW × n² × (1 − v / pitch speed) × immersion: ~4 m/s with
7.5 kW), races to its limiter when the prop leaves the water on a wave, cavitates shallow, stalls
when swamped (R pulls the cord; W/S throttle, A/D tiller). The **sailing dinghy**'s una rig
(7 m²) is driven by the apparent wind (the true wind less its own velocity): the boom sheeted
out to at most the sheet's angle, lift ⊥ the flow by the angle of attack (stall ~17°) and drag
along it, a centreboard's lift against the leeway, a rudder that steers only with way on. So
the points of sail emerge: nothing in the ~49° no-go zone, a beam reach fastest; it heels with
the side force × the height of the sail's centre of effort against its buoyancy's righting
moment and the crew hiking out; the boom slams across in a gybe (W/S sheet, Q trim, A/D tiller;
the AI beats upwind, tacking). The **canoe** is paddled, a stroke on the side that turns it.
Drawn: the sail cambered as it fills and flogging as it luffs, the boom swinging, the outboard
turning with the tiller, tilted up when off, its wash; the paddle; the oars.

**Boat sounds** (`audio/boatSound.js`, pure; `audio/boatVoices.js`, Web Audio): every boat heard
from its physics, with distance and Doppler: the outboard's note at its firing frequency
(rpm / 60 × cylinders / 2 for a four-stroke) and loudness from the power it gives, brighter
under load and out of the water, its cavitation hiss, the cord and a stall's sputter; the hull's
hiss with the speed through the water, the prop's wash, the bow slapping down on a wave (from
the bow's closing speed on the surface), water sloshing aboard, grinding aground, the mooring
line creaking under tension; each oar or paddle stroke's catch (the rowlock's knock, the plunge)
and release (splash, creak, drips); the sail flogging when it luffs, rushing when it draws, the
shrouds' Aeolian hum (0.2·U / d), the boom in a gybe; rounds through the hull.

The squads (`ai/vehicles.js`) board these boats by their own seats (their weight aboard), and
the man in the drive seat rows, motors or sails them where they go (`f.row.goal`).

The **aircraft carrier** floats by the same law (`carrierBody`): a Nimitz hull, 317 m on the
waterline and 40.8 m wide there, 100 000 t with its centre of mass 15 m over the keel, floats
~10.3 m deep with GM ~1.7 m, rolling (period ~20 s) and pitching only a fraction of a degree
in a fresh breeze. Water flooding a compartment below deck is added at its place: it settles
(~0.1 m per 1000 t), lists and trims. The flight deck and the decks below are built in the
ship's frame, and walking, the jets landing, the hatches and every voxel depend on them: so the
ship stays still there and the **sea moves instead** (`sim/water.js stepBuoyancy`): the sea
level against the hull rises by how much deeper the hull floats than at rest, and its surface
tilts by the heel and trim (the ocean, the flooding through the holes and the HUD go by it).
The hull drawn round the deck (`render/hull.js`) keeps its draft line; the sea comes up it.


**The sea by its floor and the moon** (PLAN3 CX, sim/seaState.js; [weather-sky-water.md](weather-sky-water.md#the-sea-by-its-floor-the-wind-and-the-moon)):
what floats on the sea feels the waves as the depth under it has them and the tide's level.

- *Shoaling and breaking*: a boat's waves (without a view: the weather's spectrum) are the open
  sea's times `shoalFactor(depth, Hs, Tp)`: Ks = √(c_g0/c_g) by the depth under its keel (a little
  lower at middle depths, higher in the shallows), no higher than 0.78 of the depth (broken), at
  least 12 %; worked out again when the wind, the fetch or the level (the tide) changes. In deep
  water as before (Ks = 1): the open-sea tests are unchanged.
- *Refraction*: in water shallower than ~0.4 of the waves' deep-water length the shore's wave takes
  over (`shoreWave`: its crests along the depth contours, running in to the shore), felt over the
  hull as a plane wave through its middle; with a view the very waves drawn (render/ocean.js
  `heightAt`, `oShore`).
- *The tide*: the sea's level rises and falls (`stepSeaState`, once a second); the boats' water
  level and the frigates' (`F.level`) with it, so a boat moored in the shallows lifts off and
  settles on the sand with the tide.
- *The fetch*: a sea over a short fetch is lower and shorter (`waveSpectrum` with weather.fetch):
  a lake's chop rocks a boat more quickly and less.

## Rigid-body physics (src/physics)

(The water in the rigid world: `buoyancy` drags a body by its velocity relative to the water's current and puts
the form drag on its wet part; containers that fill, weigh and tip, jets that push, sluice gates: [weather-sky-water.md
"Water with weight and force"](weather-sky-water.md#water-with-weight-and-force-simwaterforcejs-plan3-fl), PLAN3 FL.)

One shared rigid-body engine for everything that tumbles, rolls, swings or drives, colliding with
the voxel world and with each other. Plain ES modules, no three.js (it runs in the tests as it
runs in the browser), deterministic (no `Math.random`: `world.rng` is seeded).

```js
import { PhysicsWorld, Box, Sphere, Capsule, ConvexHull, Compound, VoxelSet, VoxelGridCollider,
         HingeJoint, BallJoint, FixedJoint, DistanceJoint, SliderJoint, buoyancy } from './physics/index.js';

const world = new PhysicsWorld({ collider: VoxelGridCollider.fromWorld(sim.world) }); // fixedDt 1/60, substeps 2
const crate = world.createBody({ shape: new Box(0.3, 0.3, 0.3), position: [5, 2, 5], material: 'oak', density: 600 });
world.addJoint(new HingeJoint(null, door, hingePoint, [0, 1, 0], { lower: 0, upper: 1.6 }));
world.addForceGenerator(buoyancy({ level: (x, z, y) => 1.2 }));       // water at 1.2 m
world.onImpact((e) => sound(e.materials, e.speed, e.energy, e.point)); // { a, b, point, normal, impulse, speed, energy, materials, cell }
world.step(dt);                                   // as many fixed steps as dt holds
const { position, quaternion } = crate.interpolated(world.alpha);    // drawn between the last two steps
world.raycast(from, dir, 50); world.sphereCast(from, dir, 0.2, 50); world.overlapSphere(c, r);
world.explosion(center, { energy: 2e5, radius: 4 });
```

**Bodies** (`body.js`): dynamic, static or kinematic (`setKinematicTarget`); the pose is the centre
of mass position + a quaternion; mass and the full inertia tensor from the shape and a density
(or a mass the tensor is scaled to; a voxel set from its voxels' own masses); linear / angular
damping, gravity scale, collision filter `{ group, mask }`, `material` (a voxel material: friction
and restitution come from it), rolling resistance; `applyForce / applyImpulse / applyTorque`,
`velocityAt`, `toWorld / toLocal`, `setPose`, `interpolated(alpha)`.

**Shapes** (`shapes.js`): `Sphere`, `Box`, `Capsule` (any segment), `ConvexHull` (from points,
coplanar faces merged), `cylinderHull` (drums, barrels), `Compound` (child shapes with poses),
`VoxelSet` (a chunk of voxels: mass from every voxel, collision from its surface voxels and outer
corners). `shape.samples()` gives volume points for buoyancy.

**Collision**: sweep and prune over x (`world.js`), then `collide.js`: analytic sphere / capsule
pairs, closest-feature sphere and capsule against polyhedra, separating axes with face clipping
for polyhedron pairs (up to 4 points per normal patch), compounds child by child. Against the
world (`voxelCollider.js`): spheres against each solid cell near them with the normal components
that point into a solid neighbour dropped (a flat voxel floor has no seams to catch on),
polyhedra / voxel sets by their corners in solid cells (out through the cell's nearest open face)
and the grid's exposed corners inside them; speculative contacts within a margin that grows with
the speed; a heightfield `ground(x, z)` can stand in. Liquid voxels are not solid.

**Solver**: sequential impulses with warm starting (contacts matched to the last substep's by
position), Coulomb friction on two tangents (μ = √(μa·μb) from `physics/materials.js`, which
derives friction and restitution from the voxel materials' mechanics in `sim/materials.js`: shape
class, hardness, loss factor; measured values for ice, rubber, steel, soil...), rolling resistance
and spin friction, Baumgarte position correction above a slop, then a relax pass without it (no
bounce from pushing apart) and restitution e = √(ea·eb) for contacts closing faster than 0.5 m/s.
**Joints** (`joints.js`): ball (optional swing cone and twist limits, joint friction), hinge (angle
limits, motor, friction), fixed, distance (rod) / rope (max only), slider (limits, motor), spring
(`SpringJoint`: a coil spring and damper between two points, its force put on both bodies each
substep, its bump and rebound stops as rows: the SUV's struts, `physics/suspension.js`); all
breakable (`breakImpulse`). **CCD**: a body moving more than half its inner radius in a substep is
swept as its inner sphere against the grid and the other bodies and stopped at the first touch (a
fragment at 400 m/s does not pass through a one-voxel wall). **Sleeping**: islands (contacts and
joints); an island whose bodies have all been slow for 0.5 s sleeps; a moving body touching it, a
joint or an impulse wakes it.

**Budgets**: in the tests 200 scattered bodies settle and sleep at a few ms per fixed step while
awake (about 7 ms mean on a busy laptop) and well under a millisecond asleep; a dense pile is one
island and sleeps only when all of it is still. `PhysicsWorld.stats` has bodies, awake, sleeping,
islands, contacts, pairs and ms per step. In the simulation (below) the chunks are capped
(`maxBodies` 120, `maxVoxels` 1500 per chunk).

### In the voxel simulation (physics/simPhysics.js)

`enableRigidBodies(sim)` (or a scene with `rigidBodies: true`; the app turns it on for every scene
through `SIM_OPTIONS.rigidBodies` in `sim/createSimulation.js`, `?rigid=0` turns it off; the tests
and headless runs keep the old behaviour unless they ask) gives the simulation `sim.rigid`:

- **Debris chunks**: what the structure pass finds detached (`checkSupport` → `F_FALLING`) is
  grouped into face-connected pieces; a piece of 3..1500 voxels (not glass) becomes one `VoxelSet`
  body. Its voxels leave the grid with all their state (`sim/movingBody.js` `makeMovingBody`:
  temperature, char, burning, colour...), it tumbles, bounces, hits (impact events and sounds) and
  comes to rest; asleep it is stamped back where it lies (`restamp`), whole, still charred or
  burning, and the structure check takes it from there. In flight `world.rigidChunks` lists them
  and `render/debris.js` draws their voxels at the body's interpolated pose. Single voxels, glass
  and anything over the budget fall the old way.
- **Fire in flight** (`physics/chunkFire.js`): a chunk's voxels are off the grid while it flies,
  so the solid pass does not see them; `stepChunkFire` burns them where the body is, with the
  solid pass's laws for a voxel with exposed faces (fine fuel by its residence time, bulk fuel by
  its regression rate, faster the hotter the surface and the faster the air rushes past): the fuel
  goes down, the heat (`airQ`, `flameAcc`, radiation), the smoke and the oxygen used go into the
  air cell each burning voxel is passing through (a trail of flames and hot smoke along its path),
  neighbours on the chunk heat and catch, burnt-out voxels turn to their residue, the rest cools
  towards the air it flies through. It stays in the body's state, so the restamp puts it back
  burning with the fuel it has left. `render/flames.js` draws flames from the burning voxels of
  the chunks in flight. (Its flames, every fire's, follow the scene's light: `flameAdapt` of `sceneWhite`, 1 at
  night, ~0.4 in the afternoon sun; no particle wider than `FLAME_MAX_SIZE`; the smoke lit `SMOKE_LIT ×
  sceneWhite`: [PLAN3 DY](../plans/PLAN3.md#phase-dy--the-spell-halls-findings).)
- **Floating debris**: a buoyancy force generator on the world's water level (water voxels,
  `world.sea.level`): a wooden chunk in a pond floats; afloat it stays a (sleeping) body.
- **Loose things** (`world.loose`: drums, gas cylinders, crates, the training dummy): knocked by
  an impact or a blast (`sim/impact.js`, `sim/explosions.js`) they become bodies of their shape
  (box, 14-sided drum, capsule) that tumble and land; `o.p` / `o.rot` follow the body
  (`render/loose.js` draws them as before). A dragon picking one up takes it off the physics.
- **Fragments**: `sim.rigid.launchFragment({ p, v, size | points, material, mass, temp, thrust })`:
  a hull body with continuous collision and air drag (½ρ·Cd·A·v², a quarter of its surface as the
  tumbling piece's projected area). A burst vessel hands its shell over here (`sim/vessels.js`):
  a gas cylinder's steel (its real mass and wall) tears into its two dished ends and two or three
  lengthwise strips (curved plates), sharing a tenth of the burst energy by mass (tens of m/s, as
  BLEVE fragments fly); the valve end goes up its axis and, with the liquid still in it flashing
  out of its open end (5 % of the contents, u = √(2Δp/ρ), for 0.5 s), rockets; each piece is as
  hot as the wall it was. A voxel vessel's shell (a car's tank) is torn into sectors of its own
  voxels. A fragment's hit (`fragmentHit`) breaks glass, cracks brittle material, plugs a hole
  through a thin wall when it carries the perforation energy (≈ π·a·t²·σ/2: a board or a sheet,
  not a 10 cm plank or masonry) and goes on through, and, hot, lights what it hits or lies on; it
  cools by convection and radiation. `world.rigidFragments` lists them (`render/debris.js` draws
  each hull, glowing while hot). Without `sim.rigid` (the headless default) the shell voxels fly
  as before.
- **Explosions**: `explode()` pushes every body in range (`physics.explosion`, with the v0 law it
  throws voxels by).
- **Impacts**: each one over 15 J becomes a `world.events` `{ type: 'impact', kind: 'rigid',
  materials, energy, speed, mass, pos }` for the sound (audio/sound.js) and a noise the guards
  hear; `sim.rigid.onImpact(fn)` has the raw events (for the material-impact synthesis).

### Furniture as bodies (sim/furniture.js; PLAN2 K)

A model's `built.furniture` (the catalogue `models/furniturePieces.js`; one piece a scene object:
`furniturePiece`; a whole house: `furnishedHouse`; the city's flats: `city/furnish.js` with
`bodies`) is a list of pieces `{ kind, def, p, yaw }`, each a few boxes of its materials in its own
frame (origin on the floor under its middle, front at +z). `createSimulation` makes them bodies of
the simulation's rigid-body world (`initFurniture`, turning `sim.rigid` on), before the fires start.

- **The body**: a `Compound` of its parts (a round part an eight-sided hull: a vase rolls), each
  part's mass its material's density × its volume × its fill (a bookshelf's carcass, a hollow pot):
  a wooden chair ~8 kg, a three-seat sofa ~80 kg, a bookshelf ~28 kg, a book ~1 kg, a double bed
  ~130 kg. Friction from what it stands on (its lowest part's material, `physics/materials.js`),
  restitution at most 0.2. Group `FURNITURE_GROUP` (cars, debris and other furniture meet it; the
  people's car-only bodies do not).
- **Set down and asleep**: each starts where the model put it, set onto the voxels under its
  footprint (up onto a rug, down onto a worktop a voxel lower), out of a wall or a curtain it was
  put into (a model's wall face half a voxel off the grid's), and what stands on or in another
  piece (a vase on a table, books on a shelf, a TV on its stand) moved with it. All asleep: no
  integration, no contacts; a moving body that touches one, an impulse, a blast, or the floor under
  it burnt or blown away (looked at when the grid changes, at most once a second) wakes it. It
  falls, slides, tips over its centre of mass, stacks, and sleeps again when still (the world's
  sleep: 0.5 s slow).
- **Pushed**: a man walking into a piece shoves it at his hips' height (or its top): a force by how
  far he is into it and how fast (~1800 N/m, 120 N per m/s), no faster than he goes (a light thing
  is carried along, not flung); up to 300 N for you or a man running, 70 N for one walking calmly,
  who brushes only what stands on the floor (the AI walks through things, not round them: a chair
  slides a little, a table stays, the plates on it are left alone). A chair shoved hard slides and,
  let go at speed, catches its feet and goes over (it does when μ·h > b: its friction times the
  height of its centre of mass over half its base); eased off, it stops on its legs.
- **Breaking**: glass and china (`def.breaks`) shatter when a hit's speed change (the impulse over
  its mass, or the closing speed) passes 2.6 m/s (glass) or 3 m/s (china), twice that onto
  something soft (foam, fabric, a rug, leaves, soil): a vase knocked off a 0.76 m table or a glass
  dropped from a metre breaks, one from 8 cm does not. Its body goes, its shards fly on with its
  velocity (`w.shards`: `sim/windows.js` steps them, `render/windows.js` draws them; china as
  coloured pieces), the glass-break sound (a `glass` event) or a ceramic shatter (an `impact`
  event); a pot's earth spills (soil voxels). A blast within 1.5 × its radius breaks them too. A
  lamp's bulb breaks in a 2.5 m/s knock or when the lamp falls over (its light goes out); a TV's
  screen cracks at 3.5 m/s.
- **Fire, coupled through the air grid**: each combustible part keeps its own surface temperature,
  fuel and char. Where the part is now (the body's pose: the fire moves with it) up to three points
  along its longest side read their air cells: the gas temperature (in a flame, the flame's: up to
  ~900 °C) and the near (blurred) radiation field. Where the air cell is half floor (a floor of
  thin boards, half in the room below) it reads the cell over it, this room's air. What heats its
  exposed surface, per m²:
  - **convection** from the gas round it, 12 W/m²K (the hot layer, once it is down to the part,
    heats it this way too);
  - **the flames' radiation**, by distance and view: every flame of the fire (the voxel fire's and
    the burning furniture's alike: `sim/farRadiation.js` gathers them into ~1.2 m blocks once a
    second, `radiantSources`) is a point source, χr·Q / (4π d²) with χr = 0.3 (no nearer than
    0.6 m: a flame is not a point), on each face of the part by its cosine, shaded by what is solid
    in the way (the line marched voxel by voxel: a wall, an unbroken pane, a floor of boards; the
    next room, the room upstairs get none). A 1 MW flame gives
    10.6 kW/m² at 1.5 m, 24 at 1 m (`pointSourceFlux`);
  - **the hot layer** over it (`layerFlux`): the air column from its top to the ceiling (its first
    solid voxel) marched cell
    by cell, each cell radiating εσ(T⁴ − Ta⁴) through what is below it, its emissivity from its smoke
    (1000 m²/kg of soot) and the hot gas' own (0.1 /m), and the ceiling's surface through all of
    it: a smoky layer at ~500 °C puts ~20 kW/m² on the floor's furniture, as before a flashover;
  - the face taking most of the flames and the layer counts (at least half the near field), looked
    at four times a second; it loses εσ(T⁴ − Ta⁴) by its own radiation.

  Its **thermal inertia** is its material's: the heat capacity behind each m² down to the depth the
  heat soaks in over a minute, √(α·60 s) (α = k/ρc: foam ~5 mm of 60 kg/m³, ~450 J/m²K; fabric
  ~690; pine ~3 mm of 500 kg/m³, ~2500), or half a thin part (a lampshade, a plaid). It catches
  (**piloted**: the room's flames light the gases it gives off) at its material's ignition
  temperature; where its gains and losses balance there is its critical heat flux (~8–9 kW/m² for
  foam and wood): upholstery near a burning sofa catches in tens of seconds, a wooden table top in
  about a minute or two. A piece far from any fire is looked at four times a second by its middle
  (warm gas, flames, more than 1 kW/m² arriving: then it steps).

  Burning, a flame front spreads over it from where it caught (~3 cm/s on upholstery, 1 cm/s on
  wood); it pyrolyses at its material's `burnRate` over the burning share of its surface (a quarter
  of it at most: the flame front, not the whole box), faster the hotter (×0.3–1.2) and slower as the
  oxygen round it runs low (out below 10 %). Its heat goes into the air as the voxel fire's does
  (`airQ` 70 %, radiation `radSrc` 30 %, `flameAcc` for the drawn flames and as a radiant source,
  smoke by its material's yield and colour, the oxygen it uses: `consumeO2Near`), not into one cell
  but up its flame: a third where it burns, the rest up Heskestad's flame height
  L = 0.235·Q^(2/5) − 1.02·D (Q in kW, D its footprint's diameter; a 1.2 MW sofa's ~2.4 m: it
  reaches the ceiling), each level three cells across, what reaches the ceiling (its first solid
  voxel: a floor of thin boards too, which the air grid sees as half open) spread along under
  it; those blocks are kept awake (`w.furnitureHot`, `sim/activity.js`). Its heat release is in
  `sim.stats.hrr` (the HUD's; `w.furnitureStats.hrr`, the last step's), and while anything of it
  burns the oxygen regions are updated every air step, as for the voxel fire. So the room's air, its
  walls and curtains heat, the next piece catches by the flame's radiation and the layer's, and a
  burning chair kicked across the room carries its fire along. Its parts heat each other where
  they touch; its char darkens it (`render/furniture.js`), and a charred seat is not sat on. When
  less than 30 % of its fuel is left, or the parts that hold it up have burnt through, it
  **collapses**: the body goes, its remains drop into the grid where it stood as charcoal voxels
  (burning, ~650 °C; a non-combustible part as voxels of its material), and from then on it is the
  voxel fire's; what stood on it is woken. In a 4.7 × 4 × 2.5 m concrete living room with a door
  out (test/furnitureFire.test.js), a two-metre foam sofa lit on its middle cushion grows to ~1.5 MW
  in half a minute; the armchair at its front corner (1.5 m centre to centre, ~14 kW/m² on it)
  catches at ~30 s, the coffee table in front of it at ~61 s, the fire peaks at ~3.1 MW, the layer
  under the ceiling reaches ~600 °C by two minutes, and a chair through the door in the next room,
  4.2 m away, stays cold. In the furnished house's big open living room (two rooms through an arch,
  a hall, the stairwell) the layer stays ~65 °C with the sofa at ~1.4 MW: the air model mixes the room top to bottom
  rather than keeping a sharp layer, so there the spread is by the flames' radiation (the vase's
  flowers ~18 s, the table lamp ~35 s, the coffee table ~64 s; the side table reaches ~270 °C; the armchair
  2.4 m off gets ~3 kW/m² and does not catch in two minutes). `sim.ignite(p, r)` (a
  fire start, the fire tool, a burning brand) lights the parts within r too (`igniteFurniture`).
  Not yet: water from a hose or a sprinkler does not wet a part (it goes out only for want of
  oxygen); a plastic part does not melt.
- **Seats and beds** (`world.seats`, `world.beds`, made with the world: `spotsOf`): their point and
  facing come from the body's pose each step it is awake; a piece tipped more than ~30°, burning or
  charred is not `usable` (`sim/acts.js` `seatNear` passes it over, as it does a seat on another
  floor); who sits on it when it goes over or is knocked 25 cm away gets up (`stand`). The city's
  residents (`city/life.js` `onFurniture`), at rest sitting or asleep, go onto the nearest free seat
  or bed of the building's bodies (their spot from the room's rectangle, `city/indoor.js` `spotIn`,
  says only roughly where): on the seat, 0.47 m over the root, or along the bed; with no seat
  standing there (knocked over, burnt) they stand about instead.
- **The city's level of detail**: a building's shell in the city's coarse world has no furniture;
  its inside, a place of its own (`city/cityPlace.js` `interiorPlaces`, `cityBuilding` detail
  `full`, param `bodies`), has its movable furniture as bodies (a bookshelf's books a row a shelf,
  one body each), made when you go in, all asleep: only the interior you are in has bodies. A band
  of three floors of an apartment block: ~250 bodies. The fitted things (counters, stoves, fridges,
  baths, toilets, wardrobes, shop shelves, lockers) stay voxels.

**What it costs** (test/furniture.test.js prints the table; the furnished house, 169 bodies, steps
of 1/60 s, on a shared, busy machine, so the absolute times swing by 2×):

| case (furnished house, steps of 1/60 s) | whole step ms | rigid world ms | bodies awake |
|---|---|---|---|
| the house, unfurnished | 23.9 | – | – |
| furnished, 169 bodies, all asleep | 23.0 | 0.000 (does not step) | 0 |
| the 2 s after a grenade in the living room | 101.4 | 20.2 | 57 |
| 2–12 s after (asleep again; the blast's fire and smoke go on) | 54.8 | 0.5 | 0 |

All asleep, the rigid world does not step at all (nothing to integrate or collide) and the
furniture's own pass (the fire looked at four times a second, the shoves) is well under a
millisecond: the furnished house steps as the bare one does. After a grenade ~60 bodies are awake
for a few seconds and the rigid world takes ~10–40 ms a step (compounds against the voxel grid);
then they sleep again.

### Ragdolls (physics/ragdoll.js, operator/ragdoll.js)

**A ragdoll is the rig file's** (FEAT-203, PLAN3 HB): a rig's `ragdoll` section
(public/examples/rigs/<name>.rig.json) gives per part, on one bone: its body (`a`, `b`, `radius`: a
capsule; `shape: "box"`, `half`, `center`: a plate; `shape: "sphere"`), the bone's rest position
(`rest`), its share of the mass, the part it hangs from (`parent`) and the joint to it (`ball`: `at`,
`axis`, `cone`, `twist`; `hinge`: `at`, `axis`, `lower`, `upper`, measured from the rest pose) and
`drag` (a plate's area against the air: wings, fins, sails of skin; ½ρ·Cd·A·v_n² on its thin axis, the
section's `drag: { cd, rho }`). The section's `mass` (kg at k = 1), `ageMass`, `frictionScale`,
`frictionMass`, damping and `root` (the part whose velocity is the body's). Lengths are at k = 1 and
scale with the item (the dragon's k = length / 9), the mass by k³ × its age, joint friction by its mass
and k. Its `limbs` (two-bone legs and arms: upper, lower, root, knee, end), `chains` (a spine: its rest
points and which part carries each span) and `wings` (inner and outer plate: root, wrist, tip, how far
each folds) say how a pose drawn without a skeleton goes in and is read back. One loader:
`ragdollSpec(section, { k, age, lod })`, `rigRagdoll('dragon', { k, age, lod })` (cached),
`limpRigs()` (the rigs that can go limp: the dragon, the human, the horse). `lod: 'far'`: each limb
one capsule from its root to its end with both parts' mass, its lower bone posed with the upper
(the human 7 bodies instead of 11, the dragon 18 instead of 22, the horse 9 instead of 13);
render/enemies.js takes it for a man who dies more than `RAGDOLLS_FROM_FILES.farLod` (45 m) from the
camera. `ragdollPose(spec, { chains, bones, limbs, fold })` is the pose of a creature drawn from its
points (the dragon), `Ragdoll.read()` the generic read-back (its bones, its chains' points and rolls,
its limbs' root, knee and end, its wings' fold and droop). The dragon's and the human's specs were
code (physics/dragonRagdoll.js, `humanRagdollSpec`) and are now dragon.rig.json's and
human.rig.json's, the same numbers: test/ragdollGolden.test.js runs the old falls against the
recorded ones (test/fixtures/ragdollGolden.json) — a 9 m dragon and the man fall exactly as before;
another size within millimetres to centimetres (a last-digit rounding of the scaled numbers grown by
the contacts). The horse (horse.rig.json) is the first creature to go limp from its own file
(test/ragdollRig.test.js). In the Rig workbench the section is edited under Physics & environment
(each part's body, size, mass share, parent, joint and limits; its mass), its bodies and its joints'
cones and hinge arcs are drawn in View › Physics parts (rig/ragdollView.js), and 🫠 Go limp drops it
on the stage from the pose it is in (the human's bones follow it; the dragon from its spine, head and
fold; another creature from its rest pose in its frame).

`createRagdoll(world, spec, { pose, velocity })`: capsules on the bones of a rig, ball joints with
swing cones and twist limits (spine, neck, shoulders, hips) and hinges with angle limits (elbows,
knees), built in the rest pose (so the limits are the body's, whatever pose he is in) and then
moved to the pose he is in when he goes limp. The human's (human.rig.json, `rigRagdoll('human')`)
maps the operator rig (`operator/rig.js` BONES): pelvis, torso, head, upper and fore arms, thighs and
shins, 80 kg.
`FigureRagdoll` (operator/ragdoll.js) hands an `OperatorFigure`'s skeleton over to it, blending
from the animation to the ragdoll in 0.3 s; the bones without a part (chest, head, hands, feet)
go limp to their rest pose. `render/enemies.js` does this for every soldier who dies (guards and
squads; not while held by the dragon, on a rope or aboard a helicopter) and for a man thrown alive
(by a throw, a rider off his bike, a climber come off the rock: `m.limp`); the ragdolls live in
a render-side world on the voxel grid (`RAGDOLLS.on`). A body the sim throws (ai/thrown.js) is
where the sim has it: the ragdoll gives the limbs, its hips are put each frame on the thrown
body's (`m.thrown.c`), so the drawn man does not stay behind on the drawn world's voxels while the
sim has him land metres on. Near the camera the sim's own ragdoll has him and its bones are drawn
([A body flung](#a-body-flung-simflungjs-plan3-ek)).

**Thrown out of a car** (sim/bodyRagdoll.js) the body is a ragdoll in the simulation itself, not
the render side's: `throwBody` builds the rig's ragdoll (human.rig.json's, `BODY_SPEC`, 80 kg, 4 substeps of
1/60 s) in a physics world of the sim's, the car's cabin a kinematic hull shaped by its crush, and
each contact is a blow on the part that takes it (sim/injury.js). Its bones (`m.body.bones`) are
what is drawn: `simBones` → `applyBones` on the sculpted figure, `posePlain` on a stand-in. The
crash, the glass and the injuries are in [Vehicles: the people in a crash](vehicles.md#the-people-in-a-crash).

**The dragon** (dragon.rig.json's ragdoll, `rigRagdoll('dragon', { k, age })`): straight and level
in its rest frame, as its body plan (`ai/dragon.js` PLAN, bodyRadius) had it at 9 m, scaled by its size: the spine in capsules as thick as
the body (three for the neck, chest, belly, four for the tail) chained by ball joints with cones
and twist limits, and the head; the legs sprawled (a ball at the shoulder / hip, a hinge at the
elbow / knee); the wings as two hinged plates each (the arm plate on a ball joint at the shoulder,
the hand plate on a hinge at the wrist that folds back); 3000 kg at 9 m (∝ k³, the young lighter,
the ancient heavier) shared by volume. Air drag on the wing plates lets them trail as it falls.
When a dragon dies with `sim.rigid` on (`RAGDOLLS_FROM_FILES.on`), `DragonAI.goLimp` builds the ragdoll
in the simulation's world from the pose it died in (the legs as they were, by IK), moving as it
flew (`ragdollPose`: its spine, head, legs and wings' fold); every step `limpPose(d, ragdoll)` (ai/dragon.js, on
`Ragdoll.read`) writes its pose back (`d.spine`, `d.rolls`, `d.head`,
`d.ragLegs`, `d.ragWing`), so `render/dragon.js` and the hit zones follow it. Killed in flight it
plummets; its first hard hit on the ground is the crash (the impact, `dragonDown`, the noise,
whoever is under it); blasts push it. Without rigid bodies it falls the old way.

## Gravity and time zones (sim/gravity.js, sim/timeZones.js)

Two kinds of zone over an area, placed in Edit world (models/gravityZone.js, models/timeZone.js) or
made for a while by a spell (ai/zoneMagic.js: see [People and AI](people-and-ai.md#magic-and-telekinesis-aimagicjs-aitelekinesisjs)).
Each is a box or a sphere with a soft edge (`edge` m: a smoothstep of the weight from 0 outside to 1
inside, times the spell's `fade`), so whatever crosses an edge changes smoothly, never in a jump.
A placed time zone can come on later (`delay` s: off till then, on over half a second,
`stepZoneDelays`). A sphere's middle is its object's y + the ground + half its width: to hold what
stands on the ground, sink it (a negative y) so its middle is a metre or so up.
Without a zone nothing of this runs: every consumer checks `w.gravityZones` / `w.timeZones` (a
spell's zone list is taken away when its last zone ends) or the per-thing value the zone step set.

**Gravity** (`gravityAt(w, p)`): the world's 9.81 m/s² down with the zones blended over it; a zone
pulls along its direction at its strength, or (`radial: 'in' | 'out'`: the well and the push)
towards or away from its middle. What feels it:
- loose pieces, debris, shards, leaves (their whole pull, a sideways field too), grenades, arrows,
  rockets (sim/explosions.js), men thrown hand-to-hand (ai/thrown.js);
- the rigid bodies, the shared world of the vehicles and debris (a car's tyres carry what its
  weight there is; pulled up, it lifts off) and the ragdolls, sim-side (sim/bodyRagdoll.js) and
  drawn (render/enemies.js): `zonePhysics` adds the difference as a force on each body;
- the men, dogs and animals (sim/zoneBodies.js), by their **footing** at the hips (`footing(g)`):
  under 1 m/s², or pulled up or sideways harder than down, they **float**: off their feet with the
  drift they had, the pull on them, a little drag, bumping off what they meet; after a second adrift
  they grab whatever is within reach and pull themselves along it out of the zone; their own AI is
  off (`m.zoneFloat`); when the pull comes back they fall and land (a thud; over 7 m/s it hurts).
  Afloat a man treads the air (the treadWater clip, slowed: the hands sculling, the legs loose),
  pulls himself along a hold (swim), and turns slowly as he drifts (`m.zoneFloat.rot`, `spin`: a
  tumble head over heels and a roll, more after a knock, stopped on a hold), drawn by
  render/enemies.js `tiltAfloat` about his hips, eased back upright as he lands.
  **Light** (under 6): jumps and drops by 1/k (ai/parkour.js), steps down eased as slowly as they
  fall there. **Heavy** (over 13): slowed by √(1/k); **pinned** (over 25): flat, not moving. The
  guards' and the squads' way-finding keeps out of a zone they would float or be pinned in;
- the air (sim/air.js → `zoneAirVelocity(w, windAt)`): the weather's wind kept apart (`windAt`), what
  the fire drives is the pull's: its rise turned against the local pull, as strong as its square
  root, the air it draws in and stirs scaled the same: weightless a flame is a ball and its smoke
  hangs round it; in a sideways field the plume goes sideways (with zones the air runs on the CPU).
  A burner's or a brazier's flame (sim/simulation.js heaters) stands against the pull there, as tall
  as its buoyancy, a ball round it weightless; the drawn flames (render/flames.js `liftAt`) rise
  that way and as hard (weightless they only spread with the air), the sparks fall with the pull;
- water (sim/zoneWater.js): a fountain's jet (models/waterJet.js) is drops on arcs (`w.waterDrops`),
  bending with the pull, out of the nozzle as fast as its height needs under the pull there (at
  least 1.5 m/s² reckoned: weightless it still leaves the nozzle, slowly, and the air holds the
  drops back till they hang as a cloud). The pump draws its basin down to 0.8 full and the mains
  give the rest (a fountain's float valve): before, a jet whose drops landed outside its basin (all
  of them in the weightless and the sideways bays, most on the moon) drained it in under a minute
  and then threw nothing. A pond in a weightless or lifting zone gives up its top water as globes
  (`w.globes`) that drift slowly and wobble, kept in their bay (no higher than 3 m over their water,
  turned back at the inner side of their zone's edge), and fall where the pull comes back;
- sand lifts at less wind and flies further in light gravity; snow settles only where it is pulled
  down.

Bullets are rays: their drop over a fight's ranges is centimetres, so a gravity zone does not bend
them (a time zone does slow them: below).

**Time** (`timeRateAt(w, p)`): 1 outside, the zone's `rate` inside (0 stasis, under 1 slow, over 1
fast), blended across the edge. What runs at its rate:
- the men, dogs and animals: their AI's step × their rate (`e.timeRate`, set each motion step;
  held where they are in stasis), their clips too (render/enemies.js);
- the rigid bodies, vehicles and ragdolls: each body its own scaled step (physics/world.js
  `b.timeRate`); in stasis a body is fixed, a wall to the rest;
- grenades, arrows, rockets: their dt × the rate (a grenade's fuse held in stasis). A bullet's ray
  ends where it goes into a zone slower than 0.6: it goes on as a **round** (sim/explosions.js
  `stepRound`), crawling in quarter-metre legs (each a short shot: what it meets it hits), seen
  (render/zoneFx.js); it hangs only under a thousandth (a stasis: slower than STILL a crawl still
  moves it); out of the slow it goes on as a shot with what is left of its range. (At a quarter a
  rifle round still goes 200 m/s, across a bubble in a frame or two: to see it crawl it needs a
  hundredth or less, as the timeLab's core);
- the voxels: the solid passes step each voxel with dt × the rate of its air cell (its heating,
  burning, charring; in stasis none), the power it gives the air scaled too; the air's change over
  an air step in the zone cells is scaled by their rate (`zoneAirBegin`/`zoneAirEnd`: heat, smoke,
  flames, steam, gas, oxygen frozen in stasis, doubled at 2), its flow too;
- debris, shards, leaves, water drops and globes, snow settling;
- sound: the events from inside carry their rate; audio/sound.js pitches their noise down or up.

**Seen** (render/zoneFx.js): each zone's edge a shimmering shell (a fresnel rim, ripples running
over it at the zone's own pace), its inside tinted as a volume (the shell's far side adds as much as
the view's way through the zone is long, worked out in the shader for a sphere or a turned box:
deepest across its middle, faint at its rim): gravity by its pull (weightless a pale lilac, a light
pull a moonlit grey-blue, Earth's violet, a strong or sideways one deep purple), slow blue, stasis
ice, fast warm; trails behind what moves in a fast zone; the crawling rounds; the drops (each with a
short streak along its way, so a jet's arc reads as a stream) and the globes.

**Scenes**: `gravityLab` (weightless, the moon, sideways, in a light air; a guard floating off and
tumbling, a fountain and a brazier in each bay: the jet hanging as a cloud of drops and the basin's
water drifting as globes weightless, the flame a ball; slow and short on the moon; leaning off the
pull sideways) and `timeLab` (each bubble sunk round its props, test/timeZones.test.js checks the
rate at each: a stasis coming on at 6 s, a fountain's jet arcing in from outside and hung at the
top of its arc, a fire frozen burning; a slow bubble with a fire at a crawl, a rifle firing across
its deep core (rate 0.004) where its rounds crawl, seen, and a guard (deaf to the rifle) on his
round through it; a fast one with a maple shedding leaves and a fire burning out twice as fast; a
breeze of 2.5 m/s blowing away from the view: a fast zone doubles the wind in it, and at 6 m/s its smoke blew over the camera).

**Spells in play**: U (Shift+U back) goes through the spells, the gravity and time ones after fire
bolt, gust, ward, blink and telekinesis (walk/walk.js `SPELL_ORDER`); I casts it where you look
(a zone round the first solid on your line of sight, or 30 m out). Their durations at no skill are
8–9 s for those that last (weightless, light, heavy, well, slow, haste, stasis), to about 20 s at
full skill; lift and push are short throws.

**Cost**: without a zone, the same per step as before (measured: [PLAN3 phase CO](../plans/PLAN3.md#phase-co--gravity-and-time-zones-and-their-spells)). With zones, the
air's zone cells are listed once while the zones stay as they are (a spell's fade rebuilds the list
every twentieth of its ramp), and each thing in reach looks its rate or pull up per step.

**Left**: something half in (a man's arm reaching in) takes the rate of his middle; from inside,
the world outside does not race (the camera is not in the zone's time); the voxel water and the
falling voxels of a collapse keep the plain gravity; tear gas's own settling and the rain keep the
world's.

## Forces, damage and destruction (PLAN3 DC)

What the user asked (2026-12-01): "Shooting: action = reaction, the tanks, guns also move slightly
due to force back." "Exploding pieces also have impact on agent, walls, ..; a wall can crumble on
its own weight after being shot at and fall on an agent who dies, ..." "Tank driving over objects
will crush them due to its weight eg crates, cars, ..."

### Action and reaction (sim/reaction.js)

Every shot pushes back on what fired it with the round's momentum and its powder gases':
**I = m·v + m_charge·1500 m/s** (N·s; `roundImpulse`; the masses in `ROUND_MASS`).

| Gun | Round | I (N·s) | What takes it |
|---|---|---|---|
| 5.56 mm rifle (ai/recoil.js `GUNS`) | 4 g at 940 m/s, 1.7 g of powder | 6.3 | the gun back at I / 3.4 kg (1.9 m/s); the shoulder and arms at I / (M + 6 kg); on a bipod the body behind it (40 kg); the man I / (M + 85 kg) |
| 12.7 mm on a pintle (ai/mountedGuns.js) | 46 g at 890 m/s, 15 g | 63 | 70 % into the vehicle's body as an impulse at the gun (physics/body.js `applyImpulse`: it rocks and shakes, a few cm/s a round in a 2.5 t jeep); 30 % into the gunner's grips (`gunnerPush`: his lean back, eased off in 0.25 s) |
| 120 mm HE, APFSDS (sim/tankDynamics.js `fireGun`) | 23 kg at 1050, 8.4 kg at 1700 m/s, ~8 kg of propellant | 35 400, 26 400 | the hull (`hullKick`): a surge back I / 62 t (~0.5 m/s, braked out in a few cm), a nod Δω = I·h / J_pitch (the trunnions ~1 m over the centre of mass, J = m(L²+H²)/12: ~0.1 rad/s, ~0.8° at its peak on the torsion bars), with the turret turned a roll Δω = I·h·sin(turret) / J_roll (~0.34 rad/s, ~2.5°); `c.pitchS`, `c.rollS` drawn by render/cars.js |
| 155 mm howitzer (ai/artillery.js, off the map) | 43.5 kg at 820 m/s, 12 kg | 53 700 | `trailRecoil`: the barrel (2.6 t) runs back at ~21 m/s over 1.3 m, the recoil force m v² / 2s ~430 kN against the spade's grip (350 kN): the piece slides back ~0.15 m and its wheels hop (`cp.gunKick`) |

The rifle's muzzle rise is one rule for the AI and for you: `riseFor(R, hold)` (aimed: the weapon's
own rise; at the hip 1/0.6 of it; on a bipod 0.35); the AI's climb (`stepClimb`) adds it a round, your
view's kick is `VIEW_SHARE` (0.096) of it (walk/arms.js: the rest is the gun turning in your hands).
`shotReaction(kind, hold)` gives the gun's, the shoulder's and the man's speeds back (m/s).

### Fragments (sim/fragments.js)

A cased charge (by its name: a grenade, a shell or mortar bomb, a 120 mm HE, a rocket; not a gas
cylinder, a meteor, lightning: `CASED`) bursts into pieces at its Gurney speed:

- C = E / 4.6 MJ kg of explosive, a casing of k·C kg (a grenade 2×, a rocket 3×, a mortar 6×, a tank
  shell 9×) broken into pieces of m_f (0.4 g a grenade's, 5 g a shell's): N = M_c / m_f (~700 for a
  grenade, ~3900 for the 120 mm HE); V0 = 2400 √(β / (1 + β/2)), β = C / M_c (~1500 m/s a grenade,
  ~780 a shell); slowed over L = 2 m_f / (ρ C_d A) (~40 m a grenade's piece, ~95 m a shell's).
- **Tracked**: `FRAG.perBlast` (24) a burst, `FRAG.max` (96) at once (the oldest dropped): fast
  pieces with their mass and speed, a segment a step against the men (a capsule by his stance) and
  the voxels (sim/wounds.js `raySolid`), the first met taking the hit. A man: a wound where it went
  in (sim/wounds.js `wound`, kind `fragment`, by the anatomy: the segment, the vessels and organs on
  its path; its damage by the piece's energy over a rifle round's, `dmgK`) and its momentum (a knock
  when it adds up). Glass breaks; a thin wall (a board, a sheet) is holed when the piece brings its
  perforation energy π a t² σ / 2, the piece going on with what is left; masonry is chipped (a scar,
  cracked by E / 2500 J, broken out when cracked through: many pieces in one place make a breach).
- **The rest, statistically**: each man in the open to the burst (a ray to his chest not stopped:
  a wall between takes them) takes a Poisson number of hits λ = N_rest · A / 4πd² (A his presented
  area: 0.7 m² standing, 0.4 crouched, 0.15 lying), each at a point on him by the anatomy, while a
  piece still brings more than `FRAG.wound` (80 J); `FRAG.marks` (12) more rays scar the walls round it.
- **The blast's push**: the impulse on him (sim/blast.js `blastLoad`'s `Ib`: Kingery–Bulmash's side-on
  impulse and its drag, by the one blast law, PLAN3 EF; behind a wall its shadow, beside one its
  reflection; it was i_r ≈ 300 W^⅓ (1.8 / Z)^1.3 Pa·s and a quarter behind cover, within 10 % of it from
  Z 1 to 10), over his area, plus his pieces'
  momentum, over 85 kg: staggered at Δv 0.6 m/s, knocked down at 1.5 (sim/impact.js `knockBack`):
  a grenade knocks a man down within ~1 m, not at 3 m. The dead are thrown with it (`e.blastV`).
- Cost: a grenade's burst ~6 ms (the men, the rays); the tracked pieces ~0.1 ms a step.

### Walls that fall under their own weight (sim/collapse.js)

What damages a wall marks the place (`markDamaged`: a bullet hole in masonry or concrete,
sim/wounds.js `bulletHole`; a blast, sim/explosions.js; a fragment's chip or hole). Twice a second
(`COLLAPSE.every`) each structure marked (its owner: not the ground, a car, a tree) is looked at in a
window ±4 m round the place, its full height (`loadCheck`); where the window cuts the wall, the wall
beyond holds it up:

- **Its rows' load**: what stands of each row (a cracked voxel counting for what is left of it, f the
  share of the widest row) carries the masonry over it: the stress ρ g H_above / f past the wall's
  strength `COLLAPSE.wallK` × the material's crushing strength (1.2 %: joints, eccentric load; brick
  240 kPa, concrete 360 kPa) crushes the row: it cracks a step a look and crumbles (a 3 m brick wall
  goes when a row is shot down to under ~23 % of itself).
- **Its spans**: each voxel's way down to the foot (up a column free, sideways or hanging costing the
  distance); past its material's span (`spanOf`: laid masonry 0.6 m, an arch's worth; concrete 1.2;
  timber 3; steel 5) it hangs on nothing: it **cracks and sags** a step a look (`COLLAPSE.sag`, an
  event `wallCracks`: it gives a moment's warning) and comes down after ~1 s (cut off altogether: at
  once).
- **Its foot and balance** (the whole structure in the window): under half its foot, or its centre
  of mass past what is left of it, it **topples** whole, thrown over the way its weight leans (the
  top at ~√(2 g H)).
- **On whoever is beneath it**: each falling piece (a voxel in flight, a rigid chunk) swept against the
  men round it (`stepFalling`): its harm is its energy ½ m v² (a 30 kg block from 3 m, ~900 J;
  more on the head), where by the anatomy's zones, its momentum knocks him down (event `crushed`).
- **Buried**: rubble lying in a man's room (≥ 0.05 m³ of anything that is not the ground) pins him
  (`e.buried`, `e.pinned`): he cannot move, the weight on him hurts slowly; his friends within 1.6 m
  dig him out a piece every 0.7 s (`COLLAPSE.digEvery`), anyone can through `digOut(sim, e, n)`; with
  the rubble off him he gets up (event `dugOut`).
- The tank gun's own check on its target (sim/tankGun.js `undermine`) stays as it was.
- Cost: a look ~0.5–3 ms (a 4 m window of a wall at 0.25 m); nothing without a mark.

### Tanks crush what they drive over (sim/tankCrush.js)

By its weight and push against each thing's strength (the push: ~450 kN, μ m g of 62 t; its weight on
what it climbs ~600 kN):

- **Walls, fences, crates of voxels**: each probe across its bow finds what stands there, its
  thickness t (a plank's fill counted) and its material; a cantilever from the ground, broken in
  bending when σ_t b t² / 6 < F y (σ_t: masonry and concrete a tenth of their crushing strength, wood
  half; F the bow's share of the push, y the probe's height) — or shoved along when μ m g of the
  whole thing is under the push (a crate, a barrel built of voxels). A brick garden wall (0.25–0.5 m)
  goes down, a fence, a crate; a 2 m concrete bunker neither breaks nor shifts: it stops the tank
  (`c.td.blocked`). Rock and steel (not a car's) stop it as before. `breaksInBending(M, t, F, y)`.
- **Cars** (under its bow or its tracks): shoved (the tank's momentum shared, a plastic hit), then
  climbed: the roof (holding ~3× its car's weight, `CAR_ROOF`) crushed down to the sills
  (`c.crushed.flat`: render/cars.js squashes its body), its glass burst (sim/crashGlass.js), the men
  in it hurt, the car wrecked; the tank rides up over what is left (`c.td.over`, sim/tankDynamics.js:
  its hull pitches over it).
- **Loose things** (world.loose: crates, drums): flattened and broken under its tracks (`o.broken`,
  drawn flat by render/loose.js; a rigid body taken out of the world). models/looseProps.js puts a
  row of them (or a stack of crates) in a scene.
- **Trees**: a small one (trunk ≤ 0.22 m radius, `SNAP_R`) snapped at its foot and felled forward
  (sim/trees.js `fellTree`); one of 0.4 m or more stops it.
- **Water**: wading a pond (more than 0.15 m at its bow) its hull drives a bow wave (rings,
  sim/wading.js `ring`, drawn on the water; a splash at the bow, sim/hullSpray.js `bodySplash`) and the
  water's drag ½ ρ C_d (W · depth) u² holds it back.
- The tank's drivers (ai/carDriver.js `ahead`) no longer stop for what it crushes (cars under 20 t,
  walls it breaks), only for men and for what stopped it. On the ground it sits on its tracks (the
  middle of each track counted, a 0.64 m track's long patch for its sinkage, 0.5 m under its hull:
  sim/groundContact.js); before, it sank 0.2 m on dry soil and bellied on a bank of coarse voxels.

### The meteor strike's stall (PLAN3 CZ's, traced)

A strike on `shakeLand` froze the page ~20 s in the browser. In node the strike costs a few hundred
ms over its first steps (the crater, ~300 ejecta, 2–4 rigid chunks of felled trees): the simulation
alone does not stall. What it throws at the page at once is bounded now: at most `RIGID_DEFAULTS.perStep`
(8) new rigid chunks a step and `voxelsPerStep` (4000) voxels in them (physics/simPhysics.js
`capture`: the rest falls the old way), and at most `LANDINGS` (16) debris landings a step heard and
noted (sim/vessels.js: each was an impact sound synthesised, modal partials and noise, ~300 at once
for a strike's ejecta). The stall itself, traced in the browser: the meteor's flash, a PointLight
hidden until the strike (render/natureFx.js), changed the scene's light count when shown and every lit
shader recompiled; it is kept in the scene now, dark until used. After it the strike's worst frame is
~3 s (the crater re-meshed on the main thread).

## Glass: the light through it, hurt by it, a shard as a mirror (PLAN3 DM)

The windows (models/window.js, sim/windows.js) and their shards, the glass gallery's showcase
(`?scenario=glassGallery`: a still, dusty hall on a summer morning, a window of each kind in its
south wall).

- **The light through each glass** (render/glassLight.js): the panes cast the sun's shadow
  (render/windows.js), so behind a window the floor is in its shade; each window's **light** (a
  texture over its opening, 48 texels a metre, rgb 0..2: what each point of it lets through; its
  frame, bars and cames dark, 0 where a pane is broken: the sun's own through the hole) is
  projected along the sun onto the floor (the top of the first solid the sun's ray through the
  window's middle meets past its wall), clipped to what the wall's reveal lets through (the glass
  in the middle of the wall's depth: the outer and inner openings carried along the sun overlap
  only so far), and laid on the shade as × (1 + gain · L) (a blend of the floor by itself: the
  shade lit by the sun's share; gain 3.2 × the sun's strength). (A first try multiplied the
  opening's own sunlit patch: dark rims where the reveal cut it, and under the stained windows,
  whose voxels let no sun through, only dark colours.) Float and tempered glass: a sharp clear patch, a
  faint tint. **Frosted** (glass `frosted`, or a pane's surface): dimmed to ~0.4, its edge blurred
  (the shader averages 7 × 7 taps), a soft glow spilling round it. **Leaded quarries** (inlets
  `diamonds`): the diamond lattice of the cames dark in the patch. **Stained glass**: its
  colours, each piece between the cames its own (round its pane's), pools of colour that move over
  the floor with the sun. **Thick** glass (glass `thick`: bullseye, rippled crown glass): the
  patch dimmer, laced with bright caustic lines (its rings and ripples focusing the light). A
  crazed laminated pane: milky; a broken pane: the plain sun through the hole. All by the sun's
  strength on the ground (its height, the sunshine; under cloud or at night nothing). Laid anew
  four times a second (~0.2–0.5 ms for the gallery's eight windows); a window's textures built
  once and when a pane breaks (5–25 ms each).
- **The shafts** between the glass and the floor are drawn only where the air scatters light
  (`shaftAir`): outdoors fog, mist (the air near saturation), rain, falling snow, smoke (the air
  grid's), a sandstorm's or a blast's dust (sim/senses.js `dustAt`); indoors a still, dusty room's
  motes: a weather zone's `dust` (models/weatherZone.js, 0..1: the room's air). In clean air no
  shaft is drawn at all. Then 6 (beam tier 1) or 10 (tier 2) slices between the window and its
  patch, each the window's transmission (coloured shafts with the came lattice in them through
  stained glass), additive, fading toward the floor; none at the beam tier 0.
- **Hurt by glass** (sim/glassHurt.js): a shard falling through a man (the zone of his body it is
  in, sim/anatomy.js `hitAt`) cuts him by its energy (½mv²) times its edge (a float shard 1, a
  stained piece 0.8, a tempered cube's blunt corners 0.15), less what covers him there (`GUARD`, J:
  cloth 0.6, gloves 3, boots and a helmet 40, plates 100) and the skin's 0.25 J: a small cut bleeds
  a little (`e.cuts`, `e.bleed`), past 2.5 J it is a wound (sim/wounds.js `glass`); once a shard,
  then it glances off and falls on. You: `w.playerHits` ('Cut by glass').
- **Walking over broken glass**: each man is looked at every 0.25 s; moving over lying shards it
  crunches (an impact's sound, glass on what they lie on; heard by the others as a footstep,
  louder running) and grinds them smaller; in boots nothing else, barefoot it cuts the soles,
  crawling the hands and knees (gloves and the cloth over them hold some of it).
- **A shard as a mirror**: a man trained to look round a corner with a mirror (ai/skills.js
  `mirrorPeek`) who has none picks up a float shard or a stained piece a hand across (6 cm and
  over) lying within 1.2 m (`e.mirror = 'shard'`: ai/peek.js then holds it out at the corner, his
  head in cover). You: E picks one up (walk/walk.js); Z / X at a corner then hold it out at arm's
  length (0.85 m, not the 0.42 m of a lean).
- **A shard as a knife** (sim/glassHurt.js `shardStab`, `SHARD_BLADE`): short (0.9 m reach, a
  knife's lunge is 1.6), brittle (it snaps on a plate or a helmet 80% of the time, on the skull or
  the ribs 30%, an arm 15%; a small one less: then it is gone, `shardSnap`), its cut by its size
  (a hand's breadth deep, a sliver a scratch: wounds `shard`), and its back edge cuts the hand
  that grips it bare (a third of the stabs; gloves, or a strip of cloth wound round its grip,
  `e.shardWrapped`, which a man does after 4 s with no one at him). A man who has lost his knife
  (`noKnife`) and has learnt knife fighting (ai/skills.js `knife`) picks one up and fights with it
  as with a knife (ai/soldier.js `knifeFight` at `SHARD_REACH`; host.stab: `shardStab`); a man
  tied up picks one up and saws through the rope (9 s; sim/acts.js `cutFree`). Not yet: you
  using it as a knife (you pick one up and hold it out as a mirror).

## One blast, one ray, one flight (PLAN3 EF)

### One blast (sim/blast.js, sim/blastLaw.js)

Every charge goes off through `blast(sim, p, E, o)`: a grenade, a rocket, a missile, a shell's HE
(sim/tankGun.js), C4 (sim/acts.js, uncased), a tripwire's charge, a gas cylinder's or a tank's burst
(sim/vessels.js, through `BLAST_HOOK`: it sits under the cars' imports), a car's fuel tank, a boiler
or fuel vapour (sim/simulation.js), the meteor, a spell, the volcano, lightning. `explode` (sim/explosions.js)
and `battleBlast` (sim/ordnance.js) are `blast`. Left on their own: the torpedo (sub/torpedo.js: its
own column and its boats), the rig's preview explosion (rig/stage.js); a frigate's rig
(ship/frigateWorld.js `shipBlast`) is one of blast's consumers.

- **The law** (`blastAt(W, r, o)` → `{ Z, dP, I, q, wind, dPr, Ir, Ib }`): Kingery–Bulmash's
  hemispherical surface burst of W kg of TNT (E / 4.6 MJ: `tntOf`), in Swisdak's polynomial fits
  (ln y = Σ cₖ (ln Z)ᵏ by ranges), in Hopkinson–Cranz scaled distance Z = r / W^⅓: the side-on
  overpressure `dP` (1.35 MPa at Z = 1, 116 kPa at 3, 15 kPa at 10, 6 kPa at 20) and impulse `I`;
  from them (Rankine–Hugoniot, γ 1.4) the dynamic pressure `q` = 5 ΔP² / 2(ΔP + 7 P₀), the wind
  behind the front (`shockWind`), the face-on reflection `dPr`, `Ir` (C_r = 2 + 6 ΔP / (ΔP + 7 P₀): 2
  to 8), and `Ib`, the impulse on a body in the way (side-on plus its drag, C_d 1.2 · q; inside Z ≈ 1,
  where the fit's impulse dips into the fireball, held rising as Z^−1.3). `o.free`: a free-air burst
  (more than ~2 W^⅓ over the ground: half the charge's worth). `blastReach(W, key, v)`: how far a
  value still reaches (a grenade tears a limb off within ~0.6 m: bodyHarm's `BLAST.severI`).
- **What is round it**: `blastReflect(w, p, W)` the charge's worth with its image charges (each wall,
  each ceiling within ~0.9 W^⅓ m adds, the nearer the more; at most ×4, a closed room);
  `blastShadow(w, p, q)` the share that reaches q past the walls between (sim/raycast.js `rayVoxels`
  through them, glass not shielding: a thin wall leaves a quarter, each 0.45 m more about a third of
  that, at least 2 %); `blastLoad(w, b, q)` the blast record b's `{ d, dP, I, Ib, wind, shadow }` at q.
- **What it does, once** (`blast`): on the voxel grid, the voxels (explosions.js `blastVoxels`: thrown,
  cracked, the crater, the trees, the gas pipes, the fireball and its scorch, the event; under water
  none of the fire and no fragments: the dome and the plume are sim/shake.js's); the men (sim/fragments.js
  `throwFragments`: a cased charge's pieces, everyone's push by `blastLoad`'s `Ib` over his area, his
  throw; sim/bodyHarm.js `blastSever` by the same load at each limb, one shadow ray per half metre; the
  ears, sim/senses.js `bangAt`; the dust, `dustCloud`); the walls' load (sim/collapse.js `markDamaged`);
  the AIs told; the boats holed and their men hit (`boatSeatsBlast`); a frigate's rig; the rigid bodies;
  off the grid, the helicopters' parts, the boats, the men and you (sim/ordnance.js `battleConsumers`).
  Either way the vehicles' bodies pushed (physics/vehicleCore.js `blastVehicles`, a car's dents by the
  push: physics/carCore.js `blastDents`), the cars' parts damaged by **the one `carBlast`**
  (sim/ordnance.js; a rocket's amount, scaled down under 0.25 MJ), and the ground's and the air's waves
  (sim/shake.js `shakeBlast`). o: `{ name, owner, voxels (false: the caller breaks its own voxels and
  tells of it), flash, water, cased (false: no fragments), skipCar, ctx }`; returns its record
  `{ p, E, W, Weff, free, R, under, name }` (the last eight in `w.blastLog`; `w.blastMs` the time spent).
- Readers of the law alone: sim/shake.js `overpressure`, `shockWind`, `tntOf` (the air's push on what
  it bends); sim/vessels.js `blastOverpressure` (kPa, a cylinder's inspector); fragments' `blastImpulse`.
- Not yet: the voxels are still broken by explode's speed rule (thrown past 3 m/s, steel past 8), not by
  the law's load against their strength; the eardrums by `bangAt`'s decibels, not by `dP`; the
  blast's own sound and light by its name.

### One ray walker (sim/raycast.js)

`walkCells(h, from, d, maxT, visit, origin?)` is the Amanatides–Woo walk every voxel ray takes:
every cell the ray crosses, in order, `visit(x, y, z, t0, t1, axis)` with its way in and out and the
axis it came in across (true stops it). On it: ai/sight.js `traceVoxels` (the lines of sight, the
laser, friendly fire, the tank's gunner), sim/wounds.js `raySolid` (bullets, fragments, the scorch, a
blast's cover) and `layerAlong` (what a round goes through: the exact length in each voxel, it was
fifth-of-a-voxel samples), audio/acoustics.js `castRay` and `occlusion` (exact lengths, were half-
voxel samples), physics/voxelCollider.js `rayGrid` (any grid with an origin), sim/blast.js's shadow.
`rayVoxels(w, from, dir, max, o)` the one with options: what stops it (`stop`: 'solid' (the default),
'glass', 'water', 'fluid' or a predicate; `glass: false`), what it reports: `hit { i, t, p, n, mat }`
(the face it went in by), `layers` (every voxel crossed with its length), `thickness` (m of solid,
by each voxel's fill), `exit { t, p, n }` (`through`: it goes on through that much). People and
vehicles stay their own tests on the segment (sim/wounds.js `shoot` by the anatomy, sim/ordnance.js
`firstHit`); a round's water entry (sim/wounds.js `waterEntry`) still samples.

### One flight (sim/projectiles.js)

`stepProjectile(b, dt, o)` moves `b { p, v }` a step and returns where it was: a motor (`thrust`
m/s² along its way), the drag relative to the air (`wind`) by shape, `drag`: a round by its BC on the
**G1** or **G7** standard projectile's drag table at its Mach number (`{ bc, law }`, k = ρ C_d π / 8 BC),
a ball by a sphere's C_d (`{ m, d | A, law: 'sphere' }`), an arrow's (`'arrow'`), a length (`{ L }`, a
fragment's), solved exactly over the step along its way (u' = u / (1 + k |u| dt)); or a plain `decay`
(1/s); gravity (a number, or a zone's pull); the position by the new velocity or (`mid`) the step's
mean. On it: sim/ordnance.js (the helicopters' and the mounted guns' rounds, rockets, a missile's
coast, flares), sim/explosions.js `stepProjectiles` (grenades, arrows and fire arrows, rockets, stones,
spears), sim/fragments.js, ship/guns.js `stepBall` (round shot), sim/tankGun.js (its rounds and the
solution's `dropAt`), sim/bulletFlight.js `flyRound` (now G1), sim/launchers.js `rocketRange`.
Penetration and ricochet stay sim/ballistics.js's (`resolveImpact`, by the material and the angle).
Not on it: a thrown man (sim/thrown.js, ai/thrown.js: a body on the voxels, the audit's §20), the
predictions in closed form (ai/artillery.js), the drawn debris; the rounds of sim/ordnance.js keep
their plain decay (no BC given them), the wind is the caller's to give (only the rifle's curve does).

**Measured** (node, the same scene before and after, interleaved runs, `%TEMP%/claude/blastRays-work/bench.mjs`):
see PLAN3 EF.

## A body flung (sim/flung.js; PLAN3 EK)

Every man thrown, blasted, crashed, fallen or knocked off goes through one way in and one step: a
hip throw (ai/melee.js, its clip held to the release), a blast's throw (sim/bodyHarm.js
`blastThrow`, through sim/blast.js), the gravity push and a fall out of a gravity zone
(sim/zoneBodies.js), telekinesis let go (ai/telekinesis.js), a tornado's throw (sim/tornado.js), a
driver out through his windscreen (sim/occupants.js), a seaman struck down or thrown about his deck
(ship/deckRagdoll.js). One record (`m.thrown`), two bodies:

| tier | where | what moves him |
|---|---|---|
| `point` | far from the camera (`w.eye` past `FLUNG.near`), no camera (node, a stage), or the jointed ones all taken | ai/thrown.js `stepThrown` on the voxels (sim/thrown.js): his middle `c`, `v`, and his orientation `tilt` (pitched towards `dir` about his left-right axis, his facing `yaw` kept) turning at `spin`; off walls, down ledges, rolling and sliding to a stop; a few voxel lookups a step |
| `joints` | within `FLUNG.near` (30 m) of the camera, at most `FLUNG.joints` (4) at once | the jointed ragdoll (physics/ragdoll.js, the rig's eleven capsules) in the sim's physics world (sim/bodyRagdoll.js `jointsAt`), `m.thrown.c`/`v`/`phase`/`rolled`/walls/landings kept from its pelvis |
| `cabin` | a car's cabin (`car`): always | the same ragdoll with the cabin a kinematic hull moved with the car (`throwBody`) |
| `deck`, `laid` | a ship's deck (`on`): within `DECK_RAG.near` of the eye, else laid at once | the ragdoll in her frame (her gravity as she rolls), her decks and bulwarks as boxes |

```js
import { fling, stepFlung, flungHit, standUp, FLUNG } from '../sim/flung.js';

fling(sim, m, { v: [4, 3, 0], cause: 'blast', stun: 3 });              // the open: point or joints by the camera
fling(sim, m, { car, seat, dv, cause: 'crash', onGlass });              // out through a windscreen
fling(sim, m, { on: ship, ship: F, at, v: push, cause: 'deck' });       // down on a deck (her frame)
startFlung(m, { v, cause: 'telekinesis', from }, now);                  // ai/thrown.js: the record alone (pure)
```

- **`fling(sim, m, o)`**: `v` (m/s, world), `spin` (rad/s; default from his speed), `tilt`, `at` (his
  middle; else over his feet), `from` (the floor he went from: a drop counts from it), `cause`
  (`blast`, `crash`, `throw`, `fall`, `tornado`, `push`, `telekinesis`, `deck`, ...), `kind` (a
  throw's: its own landing is no harm), `stun` (s down at least), `phase` (`air` | `ground`:
  sliding on), `quiet` (no `flung` event: the caller has its own, `blastThrown`). → the record
  (`m.thrown`, or `m.body` for a cabin's or a deck's).
- **`stepFlung(sim, dt)`** (sim/simulation.js, every step): the hand-offs, the point bodies
  (sim/thrown.js `stepPointBodies`, was `stepThrownMen`), the plunges, the jointed bodies
  (bodyRagdoll's `stepThrownBodies`, once a step: sim/occupants.js calls it too). `stepFlungOn(sim,
  F, dt)`: a ship's men (ship/frigateWorld.js).
- **The hand-off**: a point body in the air or sliding that comes within `FLUNG.near` → the ragdoll,
  posed from his middle, tilt and facing, every part at his `v` plus `spin` about his axis; a ragdoll
  the camera leaves (past `FLUNG.far`, 42 m) or that comes down into water deep enough
  (`PLUNGE.minDepth`) → the point body from its pelvis (into the water sim/thrown.js plunges him:
  sim/waterBody.js `startPlunge`, `intoWater`); a ragdoll come to rest → the point body lying. A
  hip throw is the point body from its release (its clip before it), handed over there if near.
- **One landing**: the ground under him as anything that lands finds it (sim/ground.js `groundAt`,
  `through: 'trees,plants,grass'`, ice that bears 85 kg): a deck, a car's roof, rubble; a ship's men in
  her frame.
- **One rule of harm** (`flungHit(sim, m, hit)` → `{ harm, injuries }`): each impact on the part that
  takes it (the point body: his chest into a wall; on a landing the part his tilt brings down,
  `landingPart`: flat on his back or front the chest, the load spread ×`FLUNG.flat`; feet first a
  shin; head first the head; the ragdoll: the part its contact is on) is (1) the anatomy's
  (sim/injury.js `blow`: the part's injuries by its speed into the surface, softened by what it is),
  and (2) the impact's bruising (sim/impact.js: the energy past what a body shrugs off, onto the ground
  a `fall`, against a wall a `throw`; the whole body's mass for the point body, the part's for the
  ragdoll, only its trunk bruising); a throw's own landing (a break-fall, `ownLanding(kind)`) taken
  off both. `applyHarm(sim, m, hp, injuries, pos)`: the hp through the AI's damage for its men, his
  health no more than the injuries' ISS leaves (`healthOf`); dead of either: `killed` and
  `enemyDown`. A ragdoll's contact over `FLUNG.eventSpeed` (2.5 m/s, `eventGap` 0.15 s apart) is an
  `impact` event (heard; a ship's at its place in the world).
- **Getting up** (`standUp(sim, m, hurt)`): the point body's lying done (at least 1.2 s, or his
  stun; a crash victim 6 s): up (`getUp`, dazed through it), or hurt badly (health under
  `FLUNG.hurt` 30, or critically injured) down `FLUNG.down` (20) s (`woundedDown`). A crash victim
  critically hurt stays in the physics, stirring; the dead lie as they came to rest.
- **His own body**: `m.body` is also a man's anatomical body (sim/body.js, `'bare'`): the flung
  bones replace it while he is flung (`holdBody`) and it comes back when he gets up
  (`restoreBody`); before EK a crash victim or a seaman lost his.
- **Drawn**: `m.body.bones` (a ragdoll's) or, for a point body, `pointBones(m)` (sim/bodyRagdoll.js:
  the rest pose turned by his tilt and facing): the stand-ins while the figures load
  (render/enemies.js) no longer show a thrown man flying upright.
- **Events**: `flung` `{ cause, tier, v }`, the impacts, `injured`/`killed` (the cabin's at rest),
  `fellInWater`, `flungUp` `{ hurt }`.

test/flungBody.test.js: no camera, the point body only; near, the ragdoll and back lying, his own
body back; the hand-off both ways where he was and as fast; at most `FLUNG.joints`; the same blow the
same harm, soft hits nothing, a break-fall no harm, critically hurt he stays down; the hip throw's
turn to his back; into deep water from the ragdoll; a ship's man laid far off, a ragdoll near.

## One line simulation: ropes, cables, chains and cloth (PLAN3 EG)

Every rope, cable, chain, cord and every piece of hanging cloth is a **net** of the one solver in
sim/lines.js (pure logic, no three.js; drawn by render/ropes.js): points held by distance
constraints, stepped by XPBD in small steps (each step split into `sub` substeps of one pass;
Macklin et al. 2019). A line's segments, and each column of a cloth, are solved together as a chain
(a direct tridiagonal solve, twice a substep: Deul et al. 2018), so a heavy load on a light rope, a
stiff steel cable and a long curtain converge in one go without stretching; the rest (bending,
shear, the rows) take one Gauss–Seidel pass. A rope only pulls (its multiplier kept ≤ 0). The
tension on every segment is the multiplier, T = −λ/h².

- **Lines** (`makeLine({ kind, points, length, seg, pins, loads, touch, voxels, tail })`): points
  `seg` m apart along the path as laid (longer than the path: on along `tail`, default down). Per
  kind (`LINE_KINDS`): diameter d, mass a metre, breaking load, axial stiffness EA (the stretch at T
  is T/EA), bending EI (a beam's stiffness on the middle point of each pair of segments, a push
  only: it straightens, it does not hold a shape), a chain's `maxBend` a joint (rigid links that
  bend only so far, no stiffness below it), drag across it, its family (what cuts it: `CUTS`), its
  heat (`burn` °C: a fibre rope burns or melts through; `weak` °C: steel loses strength from there,
  to 8 % at 1000 °C; `glow`), its look (render/ropes.js) and colour.

  | kind | what | d | kg/m | breaks at | EA | stretch at 80 kg |
  |---|---|---|---|---|---|---|
  | manila, hemp | natural fibre, laid | 24 mm | 0.42, 0.45 | 48, 40 kN | 120, 130 kN | 0.65 % |
  | nylon | stretches, stores energy | 12 mm | 0.09 | 25 kN | 42 kN | 1.9 % |
  | static | climbing and rappel, kernmantle | 10.5 mm | 0.07 | 30 kN | 40 kN | 2 % |
  | dynamic | climbing, catches a fall | 9.8 mm | 0.062 | 22 kN | 9.8 kN | 8 % |
  | dyneema | very strong, little stretch | 12 mm | 0.09 | 110 kN | 3.1 MN | 0.03 % |
  | fastrope | a helicopter's 40 mm braid | 40 mm | 0.95 | 120 kN | 600 kN | 0.13 % |
  | wire, cable | steel wire rope 6×19 on a steel core | 10, 12 mm | 0.4, 0.58 | 65, 93 kN | 3.9, 5.6 MN | 0.02 % |
  | chain, ironChain | steel links 10 mm; iron 16 mm, rusted | | 2.2, 5.6 | 63, 120 kN | 20, 40 MN | ~0 |
  | cord, clothesline, wireThin | paracord; a washing line; 2 mm steel wire | 4, 4, 2 mm | | 2.5, 1.5, 1.2 kN | | |

  Wire ropes also have `minR` (the least radius over a sheave) and `kinkR`; a chain its link pitch.
- **What cuts what** (`CUTS`: a bite of damage on the segment, parted at 1): a blade parts a fibre
  rope at once, nicks a steel cable (0.04), does nothing to a chain; a cable cutter, a grinder, a
  torch take any of them; bolt cutters a chain (a cable cutter hardly); a round takes 0.55 of a
  fibre rope's strands, 0.3 of a wire rope's, half a link (two shots at one link and a load breaks it
  there). `cutLine(N, c, tool)`, `cutNear(N, p, tool, r)`, `cutAlong(N, a, b, tool, r)` (a stroke:
  for a line the first segment it crosses, for a cloth every constraint along it), `biteOf`. A tool
  that does not bite leaves a `lineCutFailed` event.
- **Breaking**: a segment's strength is the breaking load × its damage left × its heat
  (`strengthLeft`); past it the line parts there, once a step (at the weakest point: the load is off
  it then), both ends recoiling with the stored energy (v = T/√(EA·μ): a steel cable under load
  whips, `danger` past 12 m/s; its ends fray). Event `lineParted` { kind, family, why ('load',
  'cut', 'fire'), T, whip, danger, fray, s, pos }. `piecesOf(N)`: the pieces between the breaks.
- **Anchors** (`setPin(N, s | point, at, { strength, voxel, kind })`, `unpin`): a fixed point, a
  function (a rigid body, a vehicle, a hand or a harness, another net's point) or an object whose
  `.p` is followed; `voxel`: the anchor's voxel must stay solid (a chimney, a wall: gone, the pin
  goes, `lineAnchorGone`); `strength`: it lets go past that pull (a peg, a curtain ring, a bolt:
  `lineAnchorPulled`, `clothPinPulled`). `addLoad(N, s, kg)`: a load on a point.
- **Collisions**: the ground under each point (sim/ground.js `groundAt`, down from just over the
  point, through what is hidden, plants and trees; read again every 8 steps, a few points a step),
  the voxels (`voxels: true`: a point that went into a solid is put back where it was: it lies
  along the wall, over the edge), the bodies (`touch: true`; `bodiesOf(sim)`: the men, the player,
  the dogs and `world.lineBodies`, as upright capsules from sim/bodies.js's discs): a point pushed
  out of the capsule by the masses (two-way: what it took is in `N.push`, a Map body → N), dragged
  along a little with him.
- **Wind** (`envOf(sim)`): the air grid where the world has one (sim/airAt.js), else the weather's
  wind by height (the profile the air model lays on) with slow gusts and a flutter, as a drag
  across a line and on a cloth's face.
- **Heat**: `env.tempAt(p)` (the world's temperature in the air cell there) heats each segment
  towards it in ~5 s; a fibre rope past its `burn` loses strength fast and parts (`why: 'fire'`).
- **Readings**: `tensionAt(N, s)`, `maxTension(N)`, `lineAt(N, s)`, `lengthNow(N)`, `pointOf`.
- **Throwing a coil** (`throwCoil(N, from, p, vel)`): the free part (past point `from`) as a coil
  at p moving at vel: it falls and runs out by the simulation.

**Cloth** (`makeCloth({ material, origin, u, v, width, height, spacing, wet, pins, pinTop,
pinStrength, touch, color, burnt })`): a grid (`cols` × `rows`) of the same solver: structural
constraints across and down, shear diagonals, a push-only bend over every two; the columns solved
as chains. `CLOTHS`: cotton, linen, canvas, silk, wool, nylon, polyester, leather, pvc (a
tarpaulin, a strip curtain): areal mass, strength a metre of width, stiffness, bending, drag; wet
(water per dry weight) adds its mass, and changes its strength by `wetStrength` (cotton and linen a
little stronger wet, silk, wool and nylon weaker). A constraint past its strength tears
(`clothTorn`) and weakens the ones round it (a nick runs into a rip, three a step at most); a cut
(`clothCut`), a round (`roundThroughLines`: a hole where it passes) and a blast (`blastLines`:
pushed, shredded close) break constraints; `N.burnt(p)` (sim/hangingCloth.js: its voxels burnt
away, sim/cloth.js) breaks them where its fire is. `cellWhole(N, i, j)`: the renderer's cells;
`clothPoint(N, i, j)`.

**In the world** (`world.lines`; `addNet`, `removeNet`; `stepLines(sim, dt)` from sim/simulation.js
after the men on the ropes): nets near the camera (`world.eye`) step fully, between `near` and `far`
every `slowEvery` steps, past `far` they freeze (unless something that moves holds them: a man on
it, a helicopter), within the tier's `ms` (`LINE_TIERS` by `world.lineTier`, the view's quality
preset; the table itself is render/quality.js `lines` since EX, and hanging cloth has its own distances and
budget: below): ultra 70 / 220 m, 3 ms; high 50 / 160 m, 2 ms; medium 35 / 120 m, 1.5 ms; low 25 / 80 m,
1 ms; lowest 15 / 50 m, 0.6 ms. A net at rest sleeps (no wind, its pins still, not hot) until a pin
moves, a body comes near, it is cut or a blast reaches it. `world.lineStats` { nets, awake, points,
ms }. Their events go to world.events with a name.

- **The world's ropes** (ai/ropeLines.js): each `world.ropes` entry (ai/rope.js's contract is
  unchanged: top, bottom, kind) gets its line (`rope.line`, `lineOfRope`), kept each step by
  `syncRopeLines` (from ai/rope.js stepRopes). A rappel rope (`static`) runs from its **anchor**
  (`rope.anchor`: a structure it is slung round, found by ai/ropeTeam.js `anchorFor`: a chimney, a
  railing, a beam, a vent pipe, a parapet, a heavy unit by the voxel's material, with a sling and a
  carabiner; else a bolt drilled into the roof 0.8 m back; a model's: its steel eye) along the roof
  to the **edge** (over an edge protector: pinned there) and down the wall, the rest of the kit's
  length (`ROPE_KIT` 30 m, longer where the drop needs it) piled at the foot. Lowered by a man
  (`rope.lowered`) it leaves his hands as a coil (`throwCoil`) and falls and runs out by the
  simulation. A man on it holds it at his harness (`m.rope.lineS`: his place on it from the
  anchor): taut above him, slack below; the stretch through his hands is the figure's
  (operator/rig.js, render/enemies.js `ropeDrawEnds`). Left hanging after; `pullDown(sim, rope)`
  lets go of it at the anchor (it slides over the edge and falls; out of world.ropes). A fast rope
  (`fastrope`) hangs from its top (a helicopter's door: it swings under it; cut loose, its top is
  let go and it falls); a zipline is a steel `cable` pinned at both ends, the rider's pulley on it.
- **Built nets** (sim/hangingCloth.js `addBuiltNets`, from models/voxelizer.js: a model's
  `built.lines` and `built.cloths`): a line (laid in its catenary when longer than its ends are
  apart) and its pins; a cloth with its pieces (`shape`: the cells outside them are not cloth: a
  shirt's sleeves, the legs of jeans), folded over its line (`fold`: a sheet hanging both sides) and
  pegged to it (`pegs`: its points on the line's, the line loaded with its weight: it sags under the
  wash). models/clothesline.js gives its line and its wash so; models/rope.js `span`: any kind of
  line between two posts (a chain across a road, a steel cable).
- **Rounds and blasts**: sim/wounds.js `shoot` passes every shot through `roundThroughLines` (a
  rope's strands, a link, a hole in cloth); sim/blast.js `blast` calls `blastLines`.

**Static shapes** (no simulation: long still lines, drawings): `catenaryParam(span, h, L)`,
`catenaryPoints(a, b, L, n)` (a line's exact catenary for its length), `sagOfTension(w, l, T)`
(w·l²/8T), `sagOfSlack(l, slack)` (√(3·l·slack/8)), `sagPoints(a, b, sag, n, dir, side)` and
`sagAt` (the parabola), `elasticCatenary(X, h, S, w, EA)` (a cable lying on the bottom: the
frigate's anchors). Users: ship/rigging.js `sagLine` (the frigate's rigging), ship/anchors.js
`catenary`, render/frigateSail.js (the anchor cable falling), render/frigateDamage.js (the grapnel
lines), render/rail.js (the messenger wire), render/castleCourt.js (the drawbridge's chains),
render/floats.js (the moorings), render/climbRock.js (a lead rope's slack to the belayer).

**Measured** (node; the machine shared): a 30 m static rope (121 points) 0.13 ms a step; a 1.5 ×
1 m curtain (150 points) 0.2 ms; the garden's washing line and its five pieces of wash (745 points)
1.1 ms a step in a 3 m/s wind, nothing once at rest in still air. The catenary of a manila rope
(10 m over 8 m) sags 2.655 m against the formula's 2.654, its tension at the supports within 1 %;
nylon under 80 kg stretches 1.86 % (W/EA 1.87 %), steel 0.02 %, a dynamic rope 8.1 %.

### Cloth cut, torn and drawn aside (PLAN3 EX)

A ship's sails are nets of it too (ship/sails.js, PLAN3 FG): for them the solver takes an outer force on each
point (`net.force`, N, added in every small step: the wind's pressure on a sail by its angle, worked out by its
owner; such a net does not fall asleep) and gravity as a vector (`env.gv`: a net simulated in a tilted frame, a
heeling ship's). Their holes, slits and tears are the solver's (`roundThroughLines`, `sweepCut`, the threads'
strength), in her frame. See [the ships](vehicles.md).

What sim/lines.js gained for cloth that hangs in scenes and is worn (sim/clothCut.js uses it for the fighting
and the moving; models/clothWorks.js hangs it; render/hangingCloth.js draws it):

- **More that touches it** (`envOf(sim)`, each filtered by the net's box, `boxOf(N)`): `capsules` (a segment
  and a radius, a mass, its velocity: a hand, a forearm, a man's own limbs under his clothes; `world.lineCapsules`),
  `boxes` (upright boxes `{ c, yaw, half: [along, up, across], v, m }`: vehicles, `world.lineBoxes`; a point
  inside goes out through the nearest face, carried along; a cloth's own still boxes, `N.boxes`: a tarpaulin's
  load), `snags` (`{ p, r, v, strength, name }`: a model's, `world.snags`, and moving ones, `world.lineSnags`: a
  cloth point passing one faster than a drift is caught (a pin of kind `snag` that follows it), the threads round
  it nicked, so a pull rips from there; `clothSnagged`, `clothOffSnag`), a tether (`N.tether`, `N.home`: a point
  never farther from where its owner carries it), its own wind (`env.windAt`), a weight that changes (`N.wetNow`).
- **A blade's stroke** is the surface its edge sweeps: `sweepCut(N, a0, b0, a1, b1, tool)` (hilt a, tip b, from
  one place to the next) bites every constraint that passes through it and nothing else: a slit, where
  `cutAlong` takes all within a radius. `strokeThroughLines(w, …)` does it for every net whose box the stroke
  reaches (`clothSlit`). `N.why[c]` says how a constraint went (`WHY`: cut, load, fire);
  `cellSides(N, i, j)` which sides of a cell are left (and whether it was torn or burnt): what the renderer draws
  of a cut cell. A cut weakens the threads at its ends a little, a tear a lot (the rip runs).
- **A round** (`roundThroughLines`) leaves a hole where it went through the cloth (`clothHit`: the cell and where
  in it; `N.holes`: `{ i, j, r }` in the cloth's own grid, the tier's `holes` at most) and weakens the threads
  round it (0.55 of them: a second round there parts them); the cell stays cloth.
- **A curtain on its rail** (`N.rail`, `slideRings`, `drawnOpen`): each ring runs along the rail after the
  cloth under it once that leans past what the ring's friction holds (`mu` 0.3), pushing the next ring along,
  never farther from it than the cloth between them reaches: drawn aside it stays gathered; hanging in its
  pleats it stays.
- **A cloth of any mesh** (`makeMeshCloth({ pos, edges, rest, bends, bendRest, tris, material | M, free, tears
  })`): edges that hold hard when pulled and softly when pushed, its normals from its triangles. **The clothes
  on the people are nets of it**: sim/clothDrape.js `LiveCloth` (its own solver is gone) builds one from a
  drape's live vertices and the held ones their edges reach, sets the held ones and every point's tether from the
  skin each step, his posed limbs its capsules, the wind where he is its own, the cloth from `CLOTHS` by the
  garment's material (its weight the garment's); `LiveCloth.cut(a0, b0, a1, b1, positions)` takes a stroke:
  the triangles it passes through are gone from what is drawn (`index()`), the net's edges it crosses parted.
  (The drape that is baked and skinned, `drapeGarment`: seams, layers, the body's field, is still settled by
  sim/clothDrape.js's own passes when a garment is first made: a one-off bake, not a running solver.)
- **By distance and budget** (`stepLines`; `CLOTH_TIERS` = render/quality.js `hangCloth`, `LINE_TIERS` =
  its `lines`: the tiers moved into the one table): a cloth within `sim` m is simulated while the tier's
  `points` last (the nearest first), with the tier's `sub` small steps; past that it only sways (`N.lod`
  `'sway'`: not stepped, the renderer moves it), past `sway` m it is `'still'`. Taut cloth (`N.calm`: a tent's
  wall, an awning, a tarpaulin) is simulated only while stirred (`N.stir`: a cut, a round, a blast, a snag, a
  body or a vehicle at its box; 4 s). A cloth just hung settles for 1.5 s wherever it is; for the first 40 steps
  nothing rips and no pin lets go, and after that only a load borne over two steps does (one step's jolt does
  not). Nets that waited out a step's `ms` come forward by their wait: none starves. `world.lineStats` adds
  cloths, clothSim, clothSway, clothStill, clothLate, clothPoints.
  A cloth steps at its tier's rate (`hz`: its time kept, it steps the longer for it; one a hand holds or just
  cut, every step), and one farther than 4 m waits when the step's `ms` are spent. Somebody at a cloth that only
  sways has it simulated while he is at it and a second more, while there is room (twice the tier's points).
  Ultra 40 / 160 m, 5000 points, 4 small steps, 60 a second; high 26 / 110 m, 3000, 3, 60; medium 16 / 75 m,
  1600, 3, 30; low 10 / 45 m, 800, 2, 30; lowest 6 / 28 m, 400, 2, 20.
- **Hauled between two holds** (`tearBetween`): the solver's reading of a thread's load is the load that moves
  its points, not what a cloth stretched between a hand and its rings bears (a banner hauled to twice its length
  never ripped). So a cloth held by something that moves (a pin of kind `hand` or `snag`) farther from another
  of its pins than the cloth between the two reaches (its cut length there × 1 + the material's `tear`: linen
  0.10, cotton and canvas 0.12, silk 0.18, wool 0.25, nylon 0.28) has the weakest of the three give: the hold
  itself if it has a strength (a hand drawing a curtain: it slips), the pin if it has one under a hand's breadth
  of the cloth's (a ring, a peg, a stake: `clothPinPulled`), else the cloth: a rip opened at the hold across
  the pull, a thread more to each side every step (`clothTorn`, its edge ragged). A ring that runs on its rail
  gives along it: only what hauls it down or out counts.
- **The wind on it**: under the sky the weather's wind at least (by height, with its gusts), the air grid's own
  where that blows harder (a rotor's wash, a blast); indoors (`world.indoor`) the grid's draughts alone. (The
  grid's wind near the ground is slack in a small scene: banners and a flag hung limp.) A weave lets a share of
  it through (`CLOTHS.porous`: linen 0.4, cotton 0.35, canvas 0.15, a tarpaulin none), and the push on a
  cloth's face is never more than brings it to the air's own speed in a step.
- **A hung cloth's ground** is what lies under its hem: read from no higher than 0.3 m over its lowest point
  (its own rail, the bar it hangs from, the coarse voxels of what it lies over are not its ground).
- **Its own voxels are walked through** (sim/ground.js `plantAt`: hidden cotton or polyester thinner than
  `CLOTH_DENS`, as leaves are): the guard AI, the squads, the navigation and your own walk no longer treat a
  curtain or the wash as a wall (they did since EG: the way went round it).

**Hung in scenes** (sim/hangingCloth.js `addBuiltNets`, a model's `built.cloths`): `profile` (its rows along a
line of points: over a ridge, down a wall, over a load, an awning's slope and valance) with `slack`, `outline`
(a polygon: a gable, a swallowtail), `fullness` and `rings` (cut wider than it hangs, in pleats between its
rings; `rail: true`: the rings run along it), `slits` from `slitFrom` (strips, strands of beads: nothing of the
cloth missing), `pins` / `pinTop` ('shape': every column's top-most point) / `pinBottom` / `pinLeft` /
`pinRight` with their strengths (rings, stakes, lacing, a hoist), `calm`, `wall`, `hung`, `look`, `boxes`,
`draw`; a model's `built.snags` → `world.snags`. **models/clothWorks.js**: `curtain` (a pair, one, strips,
beads; cloth, colour, pattern, fullness, posts or the rail alone, what a ring holds), `tent` (a ridge tent: its
walls and roof one sheet over the ridge pole, staked and guyed; a gable; two door flaps), `marketStall` (a
striped awning with its valance, a cloth across its back, goods on its counter, a nail in a post), `banner`
(devices: pale, fess, cross, chevron, saltire, roundel; a straight foot, a swallowtail, a point), `flag`
(designs), `tarpaulin` (lashed over crates), `clothWalker` (a man on a round of up to four points).

**The fighting and the moving** (sim/clothCut.js; `stepClothWorld(sim, dt)` before `stepLines`):

- `bladeStroke(sim, m, move, o)`: 'cut' (down across from his right shoulder to his left hip), 'thrust' /
  'stab' (the point driven in, a short rip), 'slash' (straight down a cloth `dist` m ahead from `top` to
  `foot`); the blade's length by what he holds (`bladeOf`: his sword, a knife, a shard). It slits the world's
  cloth it passes through and gives the stroke, in his own frame, to the man it lands on (`e.clothCuts`,
  `e.clothCutN`): operator/clothFigure.js `applyClothCuts` (from render/enemies.js) takes it into each garment
  by a pattern he wears and each draped piece on him (a kit's cloak or mantle, a tabard). Called by the sword's
  slash and the knife's stab (sim/simulation.js), the fight pairs' stab (sim/closeCombat.js), your knife and
  your slash at cloth (walk/walk.js).
- `clothAhead(sim, m, dt, { speed, yaw, hands, blade })` → the share of his pace he keeps; asked by ai/squad.js
  (through the host), ai/enemies.js `move` and the walkers. A cloth within 0.8 m ahead at chest height: at a
  walk (under 2.3 m/s) and not a wall, the act **draw** (1.25 s at 0.6 of his pace: his left hand out, closes on
  the cloth where it meets it, three points down its fold held to the hand at 35 N at most, carried 0.62 m to
  his left, let go behind him; a forearm capsule besides; clip `curtainAside`); faster, he barges (0.75). A
  **wall** (`N.wall`) not yet open there: with a blade the act **cut** (1.25 s standing: the blade in at 1.9 m
  and drawn to the ground in steps of `bladeStroke` 'slash', clip `clothSlash`, then through the slit);
  without one he shoulders it at 0.3 of his pace. The same cloth (or the other curtain of its pair) is not his
  business again for 2.5 s.
- `tugCloth(sim, m)`: the cloth ahead held where a hand closes and hauled 0.7 m back and 0.6 m down in half a
  second (`tearBetween`: off its rings, or ripped where it has none that give).
- Vehicles: every car near a cloth is a box (`world.lineBoxes`) and its two mirrors are snags
  (`world.lineSnags`, when it moves).
- The walkers (`e.clothWalk`): from point to point of their route at their pace, turned to where they go.
- You: at a walk your hand draws a curtain aside as a man's does (no arm drawn); running you barge.

**Measured** (node; the machine shared with other work, so about twice what it does alone). The showcase `clothMarket` (24 cloths, 10 967 points, from its camera; test/clothCut.test.js prints it): the lines' step 3.5 ms on ultra (12 cloths simulated), 1.3 ms on medium (7 simulated, 17 swaying), 0.65 ms on lowest (3 simulated, 20 swaying, 1 still); all of it simulated for its first 1.5 s while it settles. A curtain of 416 points in a 3.6 m/s wind on its own: 0.5 ms a step at 2 small steps, 0.7 at 3, 1.0 at 4 (1.2–2.4 µs a point); in a world (the ground under it, the air's heat, the wind's field) about 2.5 µs a point at 3. EG's rope and garment (test/lines.test.js "cost") step no slower than before: 0.37 and 0.28 ms against 0.39–0.44 and 0.32–0.34 (that test's 1.5 ms bound fails when the machine is busy with other work; it passes alone).

### A tear that widens (PLAN3 GD)

A hole or a slit in any cloth of the solver (a sail, a flag, an awning, a tent, a curtain, the clothes on the
people: grid or mesh) grows under its load, thread by thread from its ends, until it is torn across; a seam stops
it. All of it in sim/lines.js, nothing per owner:

- **The tears and their ends** (`frontOf(N)`, worked out again when a thread goes and every 32nd step): a tear is
  the threads gone (`N.why` set: cut, torn, burnt; a strip curtain's gaps, made so, are not) and the ones weakened
  past `TEAR.seedDmg` (0.3: a round shot's hole in a sail is, a musket ball's is not), joined where one lies in
  line beside the next. Its **ends** are the whole threads beside a tear in line with its threads (two hops from
  a gone thread's ends, near parallel to it, beside it rather than on past it: the next down thread along a slit
  across a cloth, not the ones above and below it). Each end's load is concentrated by its tear's length:
  `1 + tipK·√(threads gone)` (`tipK` 0.5, to `tipMax` 3: Griffith's √a), a hole's own `seedTip` 1.4.
- **The front runs** (`tearFront(N, dt)`, from `heatAndBreak` every step, not while a cloth settles): at each end
  r = (its load over two steps × that concentration) / (its strength × what is left of it × the cloth's `tip`
  share × wet × `N.tough`). Past 1 the thread gives over the time the front takes to cross it, `TEAR.speed` 1.2 m/s
  a unit over (no more than 5 units), then parts as torn (a ragged edge, `part(N, c, 'load', true)`: at a running
  end the neighbours are not weakened as well: the front is the stress itself); under 1 what it had given slowly
  closes. `N.tearing` (threads parted this step), `N.fronts` (ends running), `tearProgress(N, c)`.
- **What holds a tear's tip** (`CLOTHS[m].tip`: the threads at its end are taken one at a time, not the strip
  together: cotton 0.15, linen 0.16, canvas 0.2, silk 0.12, wool 0.25, nylon 0.3, polyester 0.26, leather 0.4, PVC
  0.3, sailcloth 0.16, denim 0.2; beads 1: a strand breaks whole) and **wet** (`wetTip`: × (1 + wetTip·wet), wet
  threads swollen tight in the weave cannot bunch at the tip: sailcloth −0.5, cotton and canvas −0.4). **Weak**
  cloth (`N.weak` 0..1: old, rotten, burning: its owner's) and **scorched** cloth (past 0.4 of its burning heat,
  charred towards it) have less strength left (`strengthLeft`, also for the threads' whole strength).
- **Seams, hems, reef bands, bolt ropes** (`seamCloth(N, { rows, cols, edges, threads, strength, tough })`): the
  threads along it stronger (× `strength`, default 2) and marked `N.tough` Infinity: never a tear's end, so a tear
  runs up to it and stops; it gives only to its whole strength. A number for `tough` instead slows a tear there
  (× what its tip takes). Hung cloth takes `seams` (sim/hangingCloth.js; the flag and the awning are hemmed).
- **What still hangs** (`clothHeld(N)`, a grid's): its whole cells in pieces side by side; those in a piece that
  holds a pin (`held`) and, where it has tethered points too (a sail's clews), a pin and a tether (`spanned`,
  `spans` per cell); `across` when no piece holds both: torn right across, whatever ropes along its edges still
  join the pieces.

Measured (node, test/sailTears.test.js): a 2 m canvas hung from its top, slit 0.5 m across its middle, a load
along its foot: 60 kg holds it; torn across in 10.9 s under 220 kg, 1.8 s under 400 kg; under 200 kg 15.2 s dry,
1.6 s wet, 2.5 s 30 % weaker; seams down it either side stop the tear there. A mesh's slit (a garment's net)
widens the same way. The fronts cost nothing while a cloth has no tear; 0.5–1 µs a torn net a step (all fourteen
sails of a frigate, six of them slit: 7–16 µs a step).

## A voice of his or her own (PLAN3 EN)

`audio/voice.js`: every human has a voice, set in the Rig's Agent tab (Voice) or made from the body, and every
sound a human makes comes from it.

    normalizeVoice(v)                         // as kept: only the fields set, clamped; nothing: null
    voiceFromBody({ body, looks, seed })      // sex (hips/shoulders, a full beard), frame (height, neck), age (looks), rasp (heavy, old), the rest by the seed
    resolveVoice(own, { body, looks, seed, vary })   // what was set over the body's; vary: a squad member's own on top
    voiceOf(e)                                // a man's (the sim's, a squad's, a group's, an agent): cached on him; seed = name|unit|squad (or e.voiceSeed)
    playerVoice() / setPlayerVoice(v)         // yours (ui/settings.js voice; main.js at start; the Rig's 🎮 My voice)
    voiceParams(V)                            // { f0, fScale, oq, jitter, shimmer, aspir, sub, tremor, loud, rate }
    vocalState(e) → { breath, hurt, fear, mask, underwater }; applyState(P, s) → { P, post: 'mask'|'helmet'|'water'|'radio'|'' }
    renderVocal(kind, V, { sr, formants, state, seed }) → { data: Float32Array, sr, dur, ms }
    VocalCache(max).get(kind, V, o)           // rendered once per voice, state, LOD and take
    vocalLod(dist, voiceDetail, voiceNear)    // { formants, sr }
    speechFor(V, speechSynthesis.getVoices(), { shout, rate, volume }) → { voice, pitch, rate, volume }
    speechVolumeAt(d, ref)                    // the speech's loudness by distance (it has no 3D)

The fields: `sex` 0 female … 1 male, `pitch` semitones, `frame` the vocal tract's length (0.8…1.25: formants
∝ 1/frame^0.85), `age` (0 a child: f0 → 275 Hz, formants ×1.28; past 0.55 a tremor of up to 4.5 % at 5.5 Hz, a
man's voice a little higher and a woman's lower), `breath`, `rough`, `loud`, `rate`, `lang`, `speech`. A man's f0
~115 Hz, a woman's ~210 Hz.

**The synthesiser**: a Rosenberg glottal pulse (open phase a raised cosine, the closing sharp, its derivative the
lips' radiation) with jitter, shimmer and a subharmonic (every other pulse weaker: the rasp), aspiration noise gated
by the glottis, through a cascade of Klatt resonators at the vowels' formants (Peterson & Barney, ×fScale) gliding
from one vowel to the next, and a first difference. Each sound is a recipe of segments (`vocalRecipe`: the pitch
contour as × f0, the vowels, voiced and noise amounts, the envelope): shout ("hey!"), scream, pain ("agh!"),
grunt, cough (1–3 bursts), pant (out and in), laugh ("ha" ×4–6 falling), cry (sobs and gasps), whistle (tones).
The state's filter after: a mask (low-pass 1.4 kHz and a boxy 1 kHz resonance), a helmet (a 1.2 ms comb, dulled),
under water (two poles at 380 Hz), a radio (300 Hz–3 kHz and tanh clipping).

**In the SoundScape** (`audio/sound.js`): `vocal(kind, p, V, vs, { delay })` renders (or takes from the cache),
then plays one buffer through `place()` (inverse square, air absorption, the walls between, the room's reverb send,
the one-shot budget) or, with p null, straight in your head. At most `vocalVoices` sound at once: a quieter one
gives way, yours never. The events that make one: `shout`, `lightSeen`, `vocal` (`e.vocal` the kind), `cough`,
`enemyHit` with a voice (pain), `enemyDown` with a voice (a last cry), `swing` with a voice (a grunt now and
then); each carries `voice` (voiceOf the man) and `vs` (vocalState) from where it is pushed (ai/enemies.js,
sim/simulation.js, sim/gas.js, sim/senses.js, sim/wounds.js, sim/alarms.js, sim/animals.js, sim/quake.js,
story/dialogue.js, walk/walk.js). `shout(p)` and `cough()` remain as the walk calls them, made the same way.

**The speech** (`audio/radio.js`): `radioSay(text, { reply, voice })`, `shoutSay(text, { voice, volume })`,
`voiceSay(text, V, { now, idle, volume })` build the utterance from `speechFor` (the voice named, else one of the
language and sex by the seed; the pitch his f0 over the voice's own, ~115 or ~210 Hz). render/enemies.js speaks the
radio and the shouts in the event's voice, a shout as loud as he is near, a word said ashore within 10 m when
nobody else is speaking; story/dialogueBox.js his lines in his voice and yours in yours. `playVocal(kind, V)`: the
Rig's ▶.

**Saved**: `voice` on the agent (ai/agents.js normalizeAgent, agentToMan), a squad's men and the enemies built
(models/squad.js), a group's members (ai/groupBehaviour.js, with `voiceSeed` = group|agent|index), and so in scene
files (the library's agents, the squads' params); ui/settings.js `voice` for the player.

**Costs**: see PLAN3 EN (0.2–2.3 ms a render near at 16 kHz, a third to half that far; a cache hit none; ≤ 6
nodes a call). Tiers: render/quality.js `voiceDetail`, `voiceNear`, `vocalVoices`.

## One collision rule: what breaks and what is marked (sim/contact.js; PLAN3 FD)

PLAN3 FD: every pair of things that meet (a thing and the ground, debris and a wall, a crate and a
pot, a fragment and a floor) decided by one rule, from the blow and the two materials. sim/contact.js:

- **The pair** `pairOf(a, b)` → `{ friction, restitution, shareA }`: the surfaces of the two (`surfaceOf`: by the
  material's mechanics class, sim/materials.js `mechanics`, with measured overrides), μ = √(μa·μb) and
  e = √(ea·eb), or the pair's own where it is measured as a pair (`PAIR`: steel on ice 0.03, rubber on ice 0.15,
  rubber on concrete 0.9, rubber on steel 0.7). The rigid bodies' contacts (physics/world.js) take theirs from
  here: physics/materials.js re-exports `surfaceOf` and `combine` (one table; the same numbers as before but the pairs).
- **The energy** of the blow (½ μ v², μ the reduced mass: the ground and what is built infinitely heavy; or
  `energy` given), the part of it lost in the contact (1 − e²), shared by the two by their compliance (1/E; a sheet's
  `thin` × its stiffness: a car door gives by bending long before its steel does). So a pane on mud gives the mud
  nearly all of it; on concrete the pane takes ~30 %; a brick thrown onto a car door leaves the door ~95 %.
- **Breaking** (`BREAK`, `breakOf(m)`: J per kg of the piece, ÷ the thing's `fragile`): what one takes past it, it
  breaks its material's way: `shatter` (glass 2, ceramic 3, tiles 5, ice 3), `burst` (brick 12, concrete 20, stone
  30, basalt 40, bone 25), `splinter` (pine 20, oak 35, dead wood 10), `crumble` (plaster 6, soil 2), `tear` (cloth
  300, leather 500: only a great blow), `dent` (steel, aluminium, plastic: never breaks to a blow; the dent's depth
  W / (σ·A·thin)), `squash` (rubber, foam, flesh, a sandbag: `how` given), `none` (liquids). A material not listed
  gets its way by its class (brittle: shatter, granular: crumble, combustible: splinter, dense: dent). A thing of
  infinite mass breaks only by the `breakJ` given (a voxel's work: sim/crush.js `breakWork`); else it is marked.
- **The marks** (on the one struck, by the other; none on what broke, and none from what broke: its blow went
  into breaking): the soft ground an `imprint` (its depth the ground's own give: sim/groundMarks.js `soleSink`,
  Bekker, by the blow's force (the Hertz contact time of the pair, audio/physics.js `contact`) over its patch;
  grass laid flat), metal a `dent`, glass and tiles a `crack` (starred) short of breaking, stone, brick and concrete
  a `chip` from what is about as hard (at least 0.8 of its hardness: a crate does not chip concrete), wood a gouge
  (`dent`), a slide along a face a `scrape`, a thing over 300 °C a `scorch`, a body's blow over 150 J a smear of
  `blood`. `applyMarks(sim, r, at)` writes them: the imprints into the ground's marks (`markGround`, through
  `stampStrip`: the one field of PLAN3 DT), the rest as decals (w.decals, drawn by render/blood.js; `scrape` and
  `dent` are new kinds there), each turned by where it is (not by the shared random stream). At most
  `CONTACT.marksPerStep` (12) a step.
- **A piece on what is built** (`voxelBlow(M, E, anchored)`): glass over 5 J goes, a brittle (or soaked) voxel over
  20 J cracks by E/400 J: physics/simPhysics.js `fragmentHit` asks it (the numbers it had).

**Where it runs.** physics/simPhysics.js `contactOutcome(e)` on every impact of the rigid world (`onImpact`) that
has a loose thing, a debris chunk or a fragment in it (not the vehicles, whose crashes are their own, nor the
ragdolls, sim/flung.js's): the two as records (`material`, `mass`, and a loose thing's `fragile`, `thin`, `how`,
`area`; a drum's and a gas cylinder's wall thin), the slide from the relative velocity, then the marks on a fixed
one; a loose thing that breaks is `breakLoose`d (gone, and in its place shards (sim/crashGlass.js `spray`, a pot's
and ice's coloured) or rigid fragments of its stuff, splinters long and thin, with its dust), one dented gets
`o.dents` (in its own frame: render/loose.js presses its mesh in there), a sandbag settles (`o.squash`). The event
`{ type: 'broke', how, material, pieces, name }` for the log. Loose things may now be of their own size and stuff
(`o.box`, `o.material`, `o.look`; a `pot`).

**What decided it before, and what goes through it now** (✔ through the rule; — left, and why):

| Where | What it decides | Now |
|---|---|---|
| physics/materials.js `surfaceOf`, `combine` | a rigid contact's friction and bounce | ✔ moved into sim/contact.js (re-exported); the pairs measured as pairs added |
| physics/simPhysics.js `impactEvent` | a rigid impact: its sound only | ✔ and `contactOutcome`: the marks, breaking, denting (the gap: a crate dropped broke nothing and marked nothing) |
| physics/simPhysics.js `fragmentHit` | a fragment on a voxel: glass, brittle cracks, a thin wall holed, a hot one lights it | ✔ glass and brittle by `voxelBlow` (the same numbers); — the perforation (a plate's, π·a·t²·σ/2) and the ignition its own |
| audio/physics.js `contact` | the Hertz contact time and an e for the sound and sim/impact.js | — the acoustic fit (sim/impact.js's harm and knock rest on it); the rule takes its contact time for the force |
| sim/impact.js `computeImpact`, `impact` | a blow to a person or a creature: harm, knock, shockwave, crushing what is built | — people and creatures (zones, armour, knock); the rule is for things |
| sim/crush.js `crush` | a weight on what is built (a dragon's foot): glass at once, cracks by density | — the structure's |
| sim/crush.js `ramStructure`, `breakWork`, `RAM_SHARE` | a vehicle's or a dragon's ram through what is built, voxel by voxel by work | — the structure's break by work; the rule's `breakJ` takes `breakWork` for a fixed thing |
| sim/ballistics.js `resolveImpact`, `impactFx` | a bullet: ricochet, penetration, embedding by stuff and angle | — a regime of its own (hundreds of m/s; the energy spent per metre, not shared in a contact) |
| sim/ballistics.js `hailStrike`, sim/hail.js | hail: what breaks, cracks, dents, by chance | — statistical (a sample stands for many stones); its thresholds agree (glass 5 J) |
| sim/suvParts.js `crashDamage`, sim/crashDeform.js, sim/crashGlass.js | a vehicle's crash by Δv: crush, parts torn off, glass | — the car's side, by Δv; the wall's side is `ramStructure` |
| sim/tankCrush.js | what a tank drives over: bending, a car's roof, loose things flattened | — a beam's bending by its push |
| ai/dragonWalls.js | the dragon's charge, slam, sweep, fire | — through `ramStructure` |
| sim/flung.js, sim/thrown.js `stampBody` | a body landing: harm, its print | — the bodies' own (the rule skips the ragdolls) |
| sim/closeCombat.js `landClose` | blows between people | — people |
| sim/groundMarks.js `footfall`, `stampStrip`; sim/groundContact.js | feet, wheels, tracks pressing the ground | the marks' writer: the rule's imprints go through it |
| sim/wounds.js `bulletHole`, `addDecal` | a round's hole, blood, a scorch | — the bullets'; the rule writes the same w.decals |
| sim/glassHurt.js | shards cutting | — works on the shards the rule makes too |
| sim/tyres.js, sim/groundContact.js `SURFACE` | a tyre's grip by the ground | — a tyre's slip curves, not a pair of rigid materials |

**Costs** (node, this machine): `resolveContact` 3.1 µs a contact (200 000 mixed pairs); in the impact lab (48
things on four floors, 534 k voxels) the rule's own work (the marks, and the breaks spawning shards and fragments)
32–53 ms over its 91 contacts in 30 s (0.35–0.6 ms a contact, most of it a break's pieces); the whole step 6.7–8.1 ms
against 4.9 ms with the rule switched off (the difference the pieces' bodies, flying and settling).

**Tests**: test/contact.test.js (the pair table and the physics reading it; how each material breaks; the eight
things on the four floors; the marks; the energy, the force and the pair's share; `voxelBlow`; the marks into the
world and their budget; the lab's first act in the simulation).

**Left**: the vehicles' crashes and the people's blows keep their own models (above); no mark on a moving body but a
dent (a scrape on a car's paint, blood on a crate); the decals are the world's (a mark on a thing that then moves stays
where it was); a burst's pieces are hulls of its material's colour (no fracture along the thing's shape); the tear is
decided but only cloth (sim/lines.js) tears for real; the bullets and the hail keep their tables.

## Soft bodies: closed skins in the line solver (sim/softBodies.js; PLAN3 FF)

A soft body is a net of the one line simulation (sim/lines.js) of type `soft`: a closed triangle skin of points,
its edges and its bends the solver's distance constraints, stepped by `stepNet` with what every net has (the ground,
the voxels, the bodies' capsules and limbs, vehicles' boxes, the wind on its face by its normals, cuts, rounds,
blasts, heat) and, each substep, its own (net.inner):

- **Volume** (XPBD; Müller et al. 2007): C = V − V₀·fill, its gradient each point's triangles' opposite-edge cross
  products / 6; compliance V/p for a gas (isothermal: squeezed, it pushes back), none for water, jelly and sand.
  `fill` over 1 blows it up, under 1 lets it down (a leak).
- **Shape** (Müller et al. 2005 shape matching, the rotation by Müller et al. 2016's quaternion iteration): each point
  pulled `shape0` a substep to its place in the rotated rest shape; past `yield` m the rest shape takes the excess
  (plasticity: a sandbag slumps and stays).
- **Lift**: ρ_air·V·g over its skin's points (net.lift, added to gravity in the predict): a helium balloon (0.004 kg
  latex, 12.7 l) rises at ~2 m/s against its drag; its wind is sim/wind.js `windAt` with gusts (net.windAt).
- **String**: points of the same net under the knot (tension only), its end pinned (a post, a moving hand): one solve.
- **Contacts**: the ground's bounce and friction from sim/contact.js `pairOf` (rubber on soil: a ball from 1.5 m comes
  back to ~0.4 m); another soft body point by point against its skin along its normals (first substep, before the
  volume, so a push here bulges out there; shared by the two points' masses); the rigid bodies of
  physics/simPhysics.js as spheres, their impulse the points' momentum change.
- **Burst and leaks** (net.onPart from `part`): a skin constraint parting while it holds gas bursts a balloon (the rip
  across it, rest lengths × 0.35, the gas gone: `softBurst` with its J); a gas's tension by Laplace γ = Δp·r/2 held
  over a few steps past the skin's `tear` bursts it too; a ball, the water bed, a sandbag are holed (`softHoled`) and
  leak `leak` of their fill a second a hole. A round reaches it through `roundThroughLines` (net.struck: the segment
  against its triangles), a blade through `sweepCut`, a dart's point through `pierceSoft`.
- **Level of detail** (`SOFT_TIERS`, render/quality.js `softBodies`): simulated within `sim` m while the tier's
  `points` last; past it breathing as drawn (render/softBodies.js scales it about its middle, nothing written), a free
  one drifting as one (net.drift); past `wobble` m still. Heavy ones (over 1 kg) sleep in the wind.

Kinds (`SOFT_KINDS`): balloon (latex, rubber's pair, 400 N/m, bursts at γ 1400 N/m or 70 °C), ball (rubber, 0.6 bar),
beachBall, jelly (no skin of its own, its shape matched), waterBed (vinyl over ~650 kg of water), sandbag (fabric
that only pulls, 3/4 full of sand, plastic). `jiggle(J, a, dt)`: a lump of fat or muscle as one point's spring
against its bone's acceleration (the shape match's cheapest rung). On the figures since PLAN3 FH: eight lumps a
figure at the ladder's close rung (operator/rig.js `jiggleStep`; each lump's k, damping and reach from the fat and
muscle there: [people-and-ai.md "Fat and muscle that jiggle"](people-and-ai.md#fat-and-muscle-that-jiggle-operatorrigjs-jigglestep-simsoftbodiesjs-jiggle)).
Costs and what is left: PLAN3 FF.

## The ship on the engine (PLAN3 GN)

The frigate's cases (a fire in her stashed hull under way, a shot skipping and breaking her timbers,
the sea through her holes, her rig's lines parting, her sails torn and burning, a ram, a reef, her
men thrown down) are the engine's general laws, each with an engine test (test/shipOnEngine.test.js);
the ship's code adapts its data to them ([engine plan](../plans/engine-plan.md) ENG-130 … ENG-134).

- **Fire on voxels off the grid** (physics/chunkFire.js `stepChunkFire`): besides a flying chunk, any
  set of voxels with neighbours: `c.place(k, out)` (where voxel k is, world), `c.speed` (the air past
  it), `c.active` (a Set: only those warm enough are stepped), `c.gone(k)`, `c.wet(k, p)` (quenched:
  under a waterline), `c.toAir === false` (its heat kept, the caller's heater carries it),
  `c.skin === 'grid'` (the grid's thin skin by the solid pass's `skinShare`: a bulk voxel lights as
  the grid's does) and `c.flameFlux` (W/m² from a burning voxel onto its neighbours' open faces: a
  fire creeping along timbers). Returns `{ burning, q, fuelUsed, mid }`. A frigate's stashed hull
  under way is one (src/ship/frigateWorld.js `stepStashFire`: 25 kW/m², quenched under her waterline).
- **A shot's way through voxels by its energy** (sim/tankGun.js `penetrator({ p, d, budget, step,
  cellAt, cost, perMetre, onBreak, exit })` → `{ left, broken, out, stopped, at }`; `cost` a voxel's
  energy, `PEN_OPEN` for air, `PEN_STOP` for what stops it): the tank gun's penetration and a round
  shot through a ship's side (src/ship/frigateWorld.js `worldHooks.strike`).
- **A heavy ball on water** (sim/ballistics.js `resolveImpact`, class `waterShot`: a fixed critical
  angle of 7° with a sharp edge, 85 % of its speed kept on a skip, a cone of 2°; the ball's own seeded random): a round
  shot skips (src/ship/guns.js `stepBall`).
- **Water aboard by compartments** (sim/buoyancy.js): `makeHold(cells, { open, part, parts, between })`
  a hold of cells (her frame) in parts joined by openings; `stepFlood(h, dt, { toWorld, R, surface,
  holes, pump, add })` the sea through each hole under the surface at 0.62·A·√(2gh) into its part,
  between the parts the same through their openings, the pumps' outflow, more water poured in (`add`);
  `holdWater(h, V)`; each part's free surface lies level in the world (`lieWater`, as `waterAboard`'s);
  `h.at` the water's centre for its load. `restOnBed(b, minY, bottom, grip)`: a hull come down on the
  bed lies there (no deeper, its motion damped). A frigate's leaks (src/ship/shipDamage.js: two
  sides, the well between them; foundering, her ports as holes) and the submarine's flooding
  (src/sub/subSim.js) are these.
- **Rope by its breaking load** (sim/lines.js `RIG_HEMP`, kinds `hemp_<role>`: a shroud 250 kN, a stay
  300 kN, a sheet 70 kN, a brace 50 kN …, hemp scaled to it): `haulLine({ kind, length, mass, points })`
  a short line hauled by a load at its end, `pullLine(N, F, dt, wear)` → its tension; it parts where
  the solver's tension passes its breaking load. Her rig's lines near the eye (src/ship/shipParts.js).
- **A cloth's own fire** (sim/lines.js `igniteNet`, `stepNetFire(N, dt, { rate, wind })`, `netBurnt`):
  per point a burnt share; it spreads to the points next to a burning one, up three times as fast,
  down a third, fanned by the wind; threads with both ends past half part (why 'fire'), every 16th
  burnt through a `burningScrap` event. A sail's burning (src/ship/shipParts.js `igniteSail`).
- **A sail's damage is its net's** (src/ship/sails.js `tearSail`, `sailNet`, `readTorn`): a tear opens
  the net's threads in its tear order (tornOf, GD's widening), far off on a coarse net kept unstepped
  (lod 'still', not drawn) that the sail's load goes on widening (tearTo); its `torn` read back from it.
- **Hulls meeting hulls and the bed** (physics/hullContact.js): `ramContact({ mA, mB, vrel, e, qB })` →
  `{ J, E, EA, EB, holeB, holeA }` (J = (1 + e)·μ·v, ½μv² shared 70 / 30, a 0.3 m² breach under
  1.2 m); `bedContact({ M, vp, rock })` → `{ J, E, hole, stop }` (rock: her way off her, a 0.4 m² hole
  over 0.8 m/s; sand or mud: a 2 % drag, no hole). src/ship/tactics.js `stepCollisions`, `stepGrounding`.
- **Ragdolls in a moving frame** (sim/bodyRagdoll.js `makeFrameWorld({ boxes })`, `standingRagdoll`,
  `stepFrameWorld(S, dt, R)` (gravity turned into the frame by its rotation R), `settleFrameBody`;
  `snatchMan`, `releaseMan`, `stepSnatched`: a man held to a moving point by a ball joint). A ship's
  deck (src/ship/deckRagdoll.js) and the kraken's arm.
- **The engine imports no ship**: world steps registered from outside (sim/worldSteps.js
  `onWorldStep(slot, name, fn)`, `runWorldSteps`; the slots 'ships' and 'yards'), a flung body's fall
  on a frame (sim/flung.js `frameFalls`), the kraken's prey (sim/kraken.js `PREY`: her shape and what
  its blows do, filled by src/ship/worldSteps.js), the cloth cut on sails' nets (sim/clothCut.js).

Left: the hulls are not yet bodies in the shared PhysicsWorld and the links (grapnels, fouled) not
joints (their laws are the engine's; ENG-135); shipFire.js's combustion (ENG-136).

## Forces from a rig's animation (sim/rigForces.js; PLAN3 GV, FEAT-201)

Where an animation pushes on something, the rig file says so and the physics takes it from there: no creature or
machine codes its own push. A rig in a rig file (`fireSim.rigEvents` v1, rig/rigFiles.js) has two tables beside
its joints and clips:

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

- **A contact** is on a bone (or a hit zone, or a joint; `u` along a chain: a tail's part, an arm's sucker), at an
  offset, with a **shape** (box [w, h, d], sphere [r], disc [r, thick], capsule [r, length], patch [w, l]) and an
  **area** (m², else its shape's face: `shapeArea`), the **mass** behind a strike, its friction `mu` (a grip's, a
  tyre's), what it is made of; `scale: 'k'` scales it with the rig (sizes × k, area × k², mass × k³); `min` /
  `minVoxels` are the least patch it presses on a structure. Other fields (a `limb`, a `note`) are kept.
- **A force track** of a clip is keyed over time: `push`, `pull`, `grip` (keys t:N, its `dir` in the rig's frame,
  `from`/`to`), `strike` (keys t:m/s: the moment it lands and its speed; its impulse m v, its energy ½ m v², its peak
  force m v over the contact time, 10 ms by default), `ram` (the rig's own body at its speed: `mass` × k³, `share` of
  ½ m v² into what it meets), `motor` (a joint driven at keyed rad/s with its `maxTorque` at its `arm`; `mass`,
  `inertia`, `body`, `swing`, `time`: a swung part's energy), and a push `by` a motor (a part it swings: its torque
  at the part's lever).

The engine (pure, no world, no three.js, nothing made in the step; 2.6 µs a step for a 24-track clip, 0.1 µs a
track, test/rigForces.test.js):

| Call | Does |
|---|---|
| `compileRigForces(rig, { k })` | the tables made ready once (typed keys, each contact at k: `C` { area, width, height, depth, r, mass }); → R |
| `sampleRigForces(R, clip, t0, t1)` | the tracks at t1 (strikes landing in (t0, t1]) into `R.samples`: { kind, contact, value, F, J, E, area, **pressure = F / area**, dir }; → n |
| `stepRigForces(R, clip, t0, t1, world)` | the loop: `world.pose(S, pos, dir)` places each contact, `world.touch(S, pos, dir)` finds what it meets, `world.apply(S, hit)` answers it; `R.stats` its cost |
| `answerBody(F, { mass, mu }, out)` | the other body by its mass and friction: `held` (within μ N), `slid` (a = (F − μN)/m), `lifted` (F up over its weight) |
| `answerSolid(pressure, cls)` | breaks in or holds: the pressure against the stuff's crushing strength (`CRUSH`, Pa, by ballistic class) |
| `answerMotor(track, loadTorque, ω, out)` | driven at its speed, or **stalled** by a load over its maximum torque (an arm pushing a heavy container is held back) |
| `strikeOutcome(sample, cls, d, n, { layer })` | a strike through the one impact model, sim/ballistics.js `resolveImpact` (glances, embeds `depth` in, goes through) |
| `rigRamEnergy(track, v, k, massK)`, `motorEnergy(track, rigKg, L, ω, k)`, `motorSpeed(track, k)` | a ram's and a swung part's energy |
| `contactAt(c, k)`, `contactFace(c, k, h, into, o)` | a contact at scale k; its face on a structure (no less than its least patch, as deep as it goes in) |
| `rigTrack(R, clip, { kind, contact, joint })`, `rigContact(R, id)`, `sampleText(S)` | lookups and the readout |
| `normalizeRigForces(rig)` | a rig's tables checked (a track on a missing contact throws with the reason) |

Where they land (sim/rigForceSinks.js, the shared paths): `rigRam(sim, contact, k, q, dir, E, { into, speed,
width, height, skip })` (sim/rigRam.js, re-exported here: it imports only sim/crush.js, so sim/cars.js and
sim/tankCrush.js land through it without the cycle through sim/flung.js; `skip` the voxels left whole, a vehicle's own) is one sim/crush.js `ramStructure` over the contact's face (the voxels broken out nearest first by
their work, the rest cracked, the debris, dust and load check of DC); `rigBlow(sim, man, contact, { part, v, at,
name })` is a blow through the anatomy (sim/flung.js `flungHit`) by the contact's mass. A grip or a push on a free
body: `answerBody` with its mass and friction, its acceleration given to that body's own integrator (a rigid
body's impulse, a ship's hull, a soft body's points).

On it now: **the dragon's walls** (ai/dragonWalls.js reads public/examples/rigs/dragon.rig.json: the `chest`
contact and the `charge` ram, the `belly` and the `slam`, the tail's six parts swung by the `sweep` motor, the kg
behind a blow on a man) and **the close combat's strikes and kicks** (sim/closeCombat.js `landClose` lands each
blow by its limb's contact in human.rig.json (the human figure's file, with his attach points): fist 3 kg, foot 8 kg, body 5 kg; the file's strike clips carry each
move's moment and speed, checked against ai/martialArts.js), and **the kraken's grip** (sim/kraken.js reads
public/examples/rigs/kraken.rig.json, PLAN3 GW: the `sucker` contact's pull in the `grip`, `gripMast` and `drag` clips,
each a spring of the track's `stiffness` and `damping` on the arm's stretch to the track's cap, landed on her hull's
own integrator; the `bulk` contact's push in `crush` (rising over 5 s) and `dragLean`, her impulse at her near rail;
the `squeeze` contact's strike in `crush`, ½ m v² into her hull through shipDamage.hullStruck with the contact's
area for its hole, `every` s give or take its `jitter`; test/krakenForces.test.js against
test/fixtures/krakenForcesGolden.json, recorded from the old numbers: the forces exactly, and the scenes step for step, each on a seeded stream
(sim/rng.js `seedRandom(1)`: simRandom() is otherwise seeded from Math.random as its module loads)). test/fixtures/rigForcesGolden.json holds what the old
code did in the same scenes (a charge through a garden wall and one stopped by concrete, a sweep with two men, three
slams, 18 strikes and kicks: what broke, the cracks, the dragon's hurt, the men's injuries with their kN) and the
test compares.

**The vehicles' rams** are on it too (sim/vehicleForces.js, PLAN3 GX): vehicle.rig.json's `bumper` contact and
`ram` clip for a car driving into a wall (sim/cars.js `rammed`); tank.rig.json's `hull` and `ram`, and its `glacis`
and `crush` clip, its tracks' 450 kN push through what gives (sim/tankCrush.js). Each gives the share of its energy
into the structure and the face it presses with, landed through `rigRam` (the dragon's path) with the vehicles' own voxels skipped.
test/fixtures/vehicleForcesGolden.json (recorded by test/vehicleForcesGolden.mjs) holds what the hand-coded rams did in
four scenes; test/vehicleForces.test.js compares.

**The flyers' lift** (FEAT-179/201, PLAN3 GP): a `lift` track (keys t:N, its `dir` up) on a wing's or a rotor's
contact, in a clip played by the flyer's own beat's phase (its time 0..1 one wingbeat or one turn of the rotor), and
a `flight` block beside the tables saying how it flies: `mass` (kg at k = 1, × k³; the helicopter's its own load's),
`area` (m² the wind takes, × k²) and `cd`, `liftMax` (the most lift, × its weight), `holdsWind` (m/s of wind it
still holds its line against) or `authority` (m/s², how hard its flight turns it back), `stand` (m, × k: its point's
height standing) and `mu` (its feet's or skids' friction). dragon.rig.json (each wing 11.5 m², a wingbeat 0.6 → 1.9 →
0.25 × its half-weight), phoenix.rig.json (its wings, the same beat), heli.rig.json (`heli`: the rotor's disc, 4
blades a 3 % ripple). sim/flightEnv.js plays them (pure):

| Call | Does |
|---|---|
| `flightSpec(rig, { k, mass })` | the `flight` block and its clip made ready (the beat's mean lift; `kq` = ½ ρ Cd A / m; its authority) |
| `liftShare(F, phase, beat)` | its lift now over the beat's mean (1 gliding) |
| `flightAir(env)` | the air of a Rig environment: `rho` (space 0), `lift` (in the air its lift share, the environment's buoyancy) |
| `stepFlightEnv(F, S, E, dt)` | one step of the environment's drift on it: its lift against the gravity (the most `liftMax` × ρ × lift × its power: more and it sinks, the beat's pulse bobs it), the wind (½ ρ Cd A \|u − v\| (u − v), with its gusts), the steady force, a tow, the drag; its flight answering within its authority; on the ground its friction; the stage's edge (`home`, `leash`) → `S.dp`, `S.out` { state: holds, blown, sinks, down, floats, stands, slides; need, most, lift } |
| `sampleLift(F, phase, scale)`, `flightText(out)` | the clip's samples (View › Forces' arrows), the readout |

The Rig's bench moves the dragon, the phoenix and the helicopter by it in their own simulations (rig/flyerEnv.js:
their point, ground, beat's phase and power; `move(dp)`; their own code flies on from there): their world behaviour
is not touched. test/flightEnv.test.js.

**The terminal's hoists** (PLAN3 GZ): cranes.rig.json's `stsCrane` has the clips `hoistEmpty` (2.2 m/s) and
`hoistLoaded` (1.2 m/s), the `straddleCarrier` `hoist` (0.45 m/s): a motor track on the hoist joint each (its drum's
arm 0.5 m, keyed rad/s, maxTorque 368 kN·m: 65 t under the spreader; 221 kN·m: 40 t), the spreader's mass the machine's
`spreaderKg`. harbour/terminal.js `hoistSpeed` asks `answerMotor` with the box's `kg` (4 to 28 t, `boxKg`) and the
spreader's weight at the arm going up: a box over it is held under the hook (a `hoistStalled` event), lowering is free.
test/terminalLifts.test.js runs an hour of the terminal against test/fixtures/terminalLiftsGolden.json (recorded from the
hand-coded speeds by test/terminalLiftsGolden.mjs) and stalls 80 t boxes.

To move a case onto it (the kraken's grip, a vehicle's push): record the old code's results first
(test/rigForcesGolden.mjs shows how), put its contacts and a clip in its rig file, compile once at load
(`compileRigForces`, falling back to the built-in file when a kept copy lacks them), replace the hand-coded numbers
with the track's (`rigTrack`) and the contact's (`contactAt`), and land them through `rigRam` / `rigBlow` /
`answerBody` / `answerMotor`.

The Rig: Hit it › **Forces** plays a clip against a test object (a 50 kg crate, a 24 t container, a man, a brick
wall, a steel plate: rig/rigForcesBench.js): an arrow per force at its contact (as long as the log of the force,
green → red by its pressure), the object moved by its answer, each force, its pressure and what the object did read
out; the contacts and the clip's tracks are edited there and saved into the rig file (💾 Save the rig file).

## Known limits

- Nature's forces (PLAN3 CZ): a quake's building damage is by material, not by the structure's
  shape (no storeys, no resonance; a timber frame and a timber wall alike); buildings do not visibly
  rock, only the ground's tremble shows; fissures are lowered columns, not a fault's offset; slides
  move voxels a column at a time (no flowing mass with speed); cars are not shaken. A meteor's crater
  is a simple bowl (no central peak); its ejecta are the voxel debris, not a ray pattern.

- Forces and destruction (PLAN3 DC): the AI's figure does not show the shoulder's kick (`m.recoilPush`
  is a number; the climb is drawn as before); a vehicle-mounted gun shakes a car's or a boat's body,
  not a tank's (its coaxial and roof guns are not modelled); the artillery's slide is on the command
  post's off-map guns (no piece on the map to see it). Fragments: tracked ones are points, not drawn
  (what they do is: wounds, chips, holes, glass); the statistical hits do not reach the player (the
  ordnance's `playerHits` do) nor the animals. A collapse looks at a 4 m window of a wall (a building
  as one owner is looked at in pieces); a sagging span cracks but is not drawn bending; burying
  counts the rubble's voxels in the man's room (a rigid chunk lying on him counts once it is stamped
  back). The tank crushes cars and loose things by rule (the car's mesh squashed, not deformed by the
  tracks), not by contact forces in the rigid world; it does not crush a boat or another tank; the
  bow wave is rings and a splash on the voxel water, not a displaced surface.

What the impacts, bodies and sounds do not do yet (moved from docs/TODO.md on 2026-11-28; the ones
to act on are also items in the three plans indexed by [docs/TODO.md](../TODO.md)).

- Ballistics ([PLAN3 phase BN](../plans/PLAN3.md#phase-bn--ballistics-ricochets-penetration-impacts-the-seas-sounds),  [physics-and-sound.md](#bullets-ricochet-penetration-embedding-simballisticsjs-plan3-bn)):  a round through a man is not continued (no over-penetration); the shotgun's pellets fly as one  round; arrows and the tank's shells keep their own models; the soldiers hold fire for a ricochet  towards their own men but do not yet bounce rounds round cover on purpose; a chewed-out block  falls as a broken pane does (no flying debris); the ricochet whine, the strikes and the sea's  voices (the chanty, the fiddle, the pawls, the kraken, the intro's ambience) not yet heard in a  browser (headless captures have no sound).
- Bullet flight and brass (PLAN3 CV, node-tested): the cases are points with a radius (they do not stand on end or roll down a slope by its angle, they do not collide with each other or with people); a case is not kicked by a foot; the drop and drift bend only your shots past 100 m; the bullet cam's round flies through what moves into its way (the hitscan on arrival decides).
- Furniture as bodies (sim/furniture.js, PLAN2 K): water from a hose, an extinguisher or a
  sprinkler does not wet a part (a burning piece goes out only for want of oxygen); a plastic part
  does not melt; the AI walks through furniture (a man walking calmly only brushes what stands on the
  floor), it does not path round it; a piece's fire reads the air at up to three points a part (a
  long sofa's base burns as three); after a blast ~60 awake bodies cost the rigid world 10–40 ms a
  step for a few seconds; a city resident takes the nearest free seat or bed within ~3 m of the spot
  his room gives him (it may be in the next room through a wall).
