# Ballistics and blasts

What a round does when it meets something (ricochet, penetration, embedding), how it flies (drop, drift,
the bullet cam), the cases and magazines it leaves, and the one blast law, ray walker and projectile
flight every charge, ray and missile goes through.

Main files: `sim/ballistics.js`, `sim/wounds.js` (`shoot`), `sim/bulletFlight.js`, `sim/camRound.js`,
`sim/brass.js`, `sim/blast.js`, `sim/blastLaw.js`, `sim/raycast.js`, `sim/projectiles.js`,
`render/impactFx.js`, `render/brass.js`.

## Bullets: ricochet, penetration, embedding (sim/ballistics.js)

Every rifle, pistol, machine-gun and carbine round (yours, the soldiers', the helicopter gunners', the
range's firing points: `sim/wounds.js shoot`, hitscan) that meets a voxel is decided by the stuff, the
angle and its speed with a simple physical model, not a dice roll.

- **Each round by its name** (`sim/wounds.js BALLISTICS`: its muzzle speed and energy, from the weapons' rig files'
  munitions, `ai/gearRigs.js firedMunitions`): the rifle's 5.56 mm (910 m/s, 1750 J), the 5.56 mm carbine's from its short
  barrel (`carbine`, 880 m/s, 1500 J), the marksman's and the gunner's 7.62 mm, the shotgun's buckshot, the pistol's heavy
  subsonic 9 mm (330 m/s) and the loadout's compact 9 mm secondary's own round (`secondary`, firearms.rig.json `secondary`,
  a sidearm rig's munition: a 9 × 19 mm 8 g ball at 400 m/s, 640 J, G1 BC 0.14; WP-SIDEARM). The name is the shot's
  (`shoot`'s `weapon`, the AI's `ai/soldier.js ARMS` kind, the player's gun): its speed sets its ricochets (the 9 mm
  glances off steel below ~28°, a rifle round below 22°) and its report and crack (the `shot` event's speed and energy:
  [physics sounds](../sound/physics-sounds.md#gunfire-rounds-and-what-they-hit); `ai/perception.js LOUDNESS` what the
  enemy hears, 152 dB for the 9 mm carbine against the rifle's 157), its energy what it does to what it hits, and its
  name its wound (`sim/wounds.js WEAPONS secondary`; `carbine` has none of its own, a rifle round's). Its flight is
  `sim/bulletFlight.js ROUNDS` of the same name.

- **The stuff** (`ballisticClass`): steel, metal (aluminium, copper, brass), concrete, stone, brick (and
  plaster), wood, glass, earth, sand, water, flesh, soft. Each has:
  - a critical grazing angle θc at 900 m/s (steel 22°, stone 14°, metal 14°, concrete 12°, brick 9°,
    water 7°, earth 6°, sand 5°, wood 3°, glass none), scaled by (900/v)^0.3 (a pistol round glances
    off steel at ~30°);
  - a resistance R (J per metre of path for a rifle-calibre round: steel 2.4·10⁵, metal 8·10⁴, stone
    5·10⁴, concrete 3.5·10⁴, brick 2.2·10⁴, sand 7·10³, wood and flesh 5·10³, earth and water 3.5·10³,
    glass 600);
  - what a ricochet keeps of its speed, how flat it leaves, its scatter cone.
- **Ricochet**: below θc it glances (the chance falls smoothly from 1 to 0 over ~±10 % of θc). It keeps
  `keep·(1 − 0.4 θ/θc)` of its speed, leaves at `out` times its angle (off steel flatter, off earth
  steeper), in a cone, tumbling. It **flies on as a live round** (`shoot` again from the face, `seg` +1,
  at most 3 surfaces): it can hit anyone, the shooter and his own side included, its damage scaled by
  what it has left (× 1.3 tumbling; a plate or helmet stops a round with less than half its energy as a
  pistol round). A ricochet that hits you is `w.playerHits` with `ricochet`, `dmgK`. The tumbling round
  goes at most ~150 m on.
- **Penetration**: above θc it spends its energy along its way in (`layerAlong`: the voxels from the
  face, a part-full voxel by its fill, up to 1.2 m): out the back with E − ΣR·len, at v·√(E_out/E), a
  little off its line, then on as a live round (a 20 cm pine board lets a rifle round through at
  ~600 m/s). A ragged exit: its own `bulletImpact` (`outcome: 'exit'`) and a hole on the back face. Not
  enough energy: **embedded** at E/R.
- **Glass** breaks (the pane falls) and the round goes on through.
- **Water** (the sea, or water voxels anywhere): a flat round skips; a steeper one goes in and loses its
  energy within ~0.5 m (what it reaches under water it reaches with what is left, without a spark).
- **The face as it lies**: a turned plate is a staircase of voxel faces, so the normal used is a plane
  fitted to the struck object's voxels round the point (`surfaceNormal`: the direction they vary least
  in, 3 cells round, same owner only); `raySolid` steps voxel by voxel (a 3-D DDA, the face it truly
  went in by; see [one ray walker](#one-ray-walker-simraycastjs)).
- **Damage by energy**: what the round gave up chips the voxels it went into (`w.crack` += E / (toll ·
  voxel volume): concrete 2.6·10⁷ J/m³, ~15 rifle rounds on one 10 cm block, brick fewer, stone and wood
  more; steel dents and never breaks to a rifle; the anchored ground never). At 1 the block breaks out
  and falls (as a broken pane does).
- **The marks** (`world.decals`, drawn by render/blood.js): a ricochet's bright scar, a dent in steel
  (dark middle, bright ring), a pit in masonry with its chipped ring, a hole in wood with splinters.
- **What flies out** (`impactFx`: counts on the `bulletImpact` event, scaled with √(E/1750 J); drawn by
  `render/impactFx.js`): sparks off steel (16–24 short-lived hot streaks under gravity, yellow-white
  cooling to orange) and a bright spot; off concrete and stone a dust puff, chips and a few sparks;
  splinters off wood (more out of the back); a spurt of dirt off earth and sand; drops and mist off
  water; glittering shards off glass (no sparks off wood, earth, glass or water). One particle pool, two
  draw calls (hot ones additive, the rest blended), each particle a quad its vertex shader stretches
  along its motion or turns to the eye; the CPU steps them and writes their ends.
- **The sound**: steel pings and clangs, a ricochet's Doppler whine; see
  [physics-sounds.md](../sound/physics-sounds.md#gunfire-rounds-and-what-they-hit).
- **Hail** (`hailstone`, `hailStrike`): ice as the projectile at its terminal velocity by size (9 m/s a
  pea, ~28 a golf ball, 40 for 10 cm), blunt: under a stuff's threshold it bounces; over it glass
  breaks, tiles crack, metal dents, thin wood splits, leaves are shredded; masonry never. See
  [Hail](../weather/snow-ice-and-hail.md#hail).
- **The soldiers know**: a ricochet's crack past a man is a round at him whoever fired it (his `shotAt`
  with `ricochet`: ai/evade.js takes cover). Before he fires, `ricochetRisk` (the face his round would
  meet, the chance it glances, its likely way off) holds his fire when it would go past one of his own
  men (`e.holdFire = { why: 'ricochet' }`).
- **The range** (`?scenario=ricochet`; library/models/rangeTarget.json, library/models/gunRest.json, sim/gunRest.js): steel
  plates edge-on and square, a concrete slab and a long concrete wall at a graze, a pine board before
  sandbags, a pane on a post, a water trough, a concrete backstop; a rifle on a rest fires at each in
  turn every 0.7 s.
- **Cost** (node): 0.14–0.5 ms a shot on the range with its continuations (the face fit ~340 voxel
  lookups, the way in up to 60); 200 strikes' particles at once (~5,000) step and write in 0.65–2.6 ms a
  frame on the CPU, two draw calls.
- **Tests**: test/ballistics.test.js.

### A bullet's flight: drop, drift and the bullet cam (sim/bulletFlight.js, sim/camRound.js)

- **The flight** ([sim/bulletFlight.js](../../../src/sim/bulletFlight.js) `flyRound`, on the
  [one flight](#one-flight-simprojectilesjs)): drag a = −k·|v − wind|·(v − wind) with
  k = ρ·C_d(M)·π / (8·BC), BC a G1 one in kg/m² (lb/in² × 703: the 5.56 mm 0.27, the marksman's 7.62 mm
  match round 0.45, the MG's 0.40, the pistol's 0.15), C_d the G1 standard projectile's at its Mach
  number; gravity; the weather's wind (windSpeed, windDir: towards). The marksman's round leaves at
  830 m/s, keeps ~530 m/s at 500 m and falls ~2.4 m below its bore line there; 5 m/s of crosswind
  pushes it ~0.25 m aside at 300 m. The rifle is **zeroed** at 100 m (sight 6 cm over the bore):
  `holdAt(range)` is how far the round lands above or below the point aimed at.
- **The hitscan stays**: your shots past 100 m go along `chordDir`, the line from the muzzle to where
  the curved round is at the range of what the sight is on; a long shot lands low and downwind unless
  you hold over by the scope's mil-dots (1 mrad: 10 cm at 100 m).
- **The bullet cam** ([sim/camRound.js](../../../src/sim/camRound.js)): a round seen in flight. Where the
  hitscan would end is found first (`probeShot`: the first man by his hit zones or wall on the line, as
  `shoot` finds them, without effects); the flight is flown to it and bent to arrive exactly there; the
  shot is fired for real when it arrives (same muzzle, direction, options), so the hit is the hitscan's
  and the man is hit when the round reaches him. The follow camera (cinema/followCam.js) rides it slowed:
  0.2 m behind, 3.5 cm up and 5.5 cm to its right (three-quarter view, trail across the picture), placed
  again on the round after the world steps (main.js `reframe`; slowed to × 0.03 a rifle round still
  goes 0.4 m a frame at 60 fps). Drawn by render/brass.js as a jacketed spitzer of its calibre (5.56,
  7.62 or 9 mm: `ROUND_SIZE`) along its flight with a faint additive trail. A soldier's round followed
  (Shift+F7, the snipers' shots) that hits you hurts you as his hitscan would.
- **A suppressor** (ai/attachments.js): `shoot(..., { suppressed, dB, velK })`: the report 27 dB down
  (ai/perception.js: heard over ~60 % of the range), the round 2 % slower, the `shot` event marked
  `suppressed` (audio/sound.js: the report a dull cough at ~5 % of the gain, the supersonic crack still
  there; your own shot likewise).

### Cases and magazines as things (sim/brass.js)

- **Spent cases** ([sim/brass.js](../../../src/sim/brass.js) `ejectCase`): out of the port ~45 cm behind
  the muzzle, 1.8–3.2 m/s to the right, 1.5–2.5 up, a little back, spinning. Small rigid bodies (5.56 mm
  45 × 9.6 mm, 7.62 mm 51 × 12 mm, 9 mm, a red 12-gauge shell) under gravity, bounced off the voxels
  (keeping 0.42 of the speed off a hard floor, 0.12 off soil; friction μ·(1 + e) of the landing speed,
  μ 0.28 hard, 0.6 soft), turned back by a wall, rolling across their axis, then lying. A landing faster
  than 0.7 m/s ticks: a `brassTick` event (audio/sound.js plays brass on what it hit, or a steel
  magazine's knock). They land on the voxel column's top (`floorBelow`: the column swept from where it
  was to where it goes, so a long step cannot carry a case through a thin floor, a roof slab or the one
  row of ground; under an open bottom row, the ground layer's top).
- **Dropped magazines** (`dropMag`): the empty one out of a reload (yours, the AI's: `host.magDrop`),
  falling, knocking once or twice, lying flat on its side. With rounds left one can be picked up
  (`pickUpMag`, key E: the same gun's, or the same family's: the rifle's and the carbine's 5.56).
- **Bounded and cheap**: capped by tier (render/brass.js `BRASS_CAP`: 24 cases on lowest … 320 on ultra;
  magazines 4 … 32), oldest removed first; `stepBrass` does nothing while all lie still (`awake` 0); the
  two instanced meshes (cases, magazines) are rewritten only when something changed (`ver`).
- **Tests**: test/weaponState.test.js, test/attachments.test.js, test/followCam.test.js.

## One blast, one ray, one flight

### One blast (sim/blast.js, sim/blastLaw.js)

Every charge goes off through `blast(sim, p, E, o)`: a grenade, a rocket, a missile, a shell's HE
(sim/tankGun.js), C4 (sim/acts.js, uncased), a tripwire's charge, a gas cylinder's or a tank's burst
(sim/vessels.js, through `BLAST_HOOK`, which sits under the cars' imports), a car's fuel tank, a boiler
or fuel vapour (sim/simulation.js), the meteor, a spell, the volcano, lightning. `explode`
(sim/explosions.js) and `battleBlast` (sim/ordnance.js) are `blast`. Outside it: the torpedo
(vehicles/sub/torpedo.js: its own column and its boats) and the rig's preview explosion (rig/stage.js). A
frigate's rig (vehicles/ship/frigateWorld.js `shipBlast`) is one of blast's consumers.

- **The law** (`blastAt(W, r, o)` → `{ Z, dP, I, q, wind, dPr, Ir, Ib }`): Kingery–Bulmash's
  hemispherical surface burst of W kg of TNT (E / 4.6 MJ: `tntOf`), in Swisdak's polynomial fits
  (ln y = Σ cₖ (ln Z)ᵏ by ranges), in Hopkinson–Cranz scaled distance Z = r / W^⅓:
  - side-on overpressure `dP` (1.35 MPa at Z = 1, 116 kPa at 3, 15 kPa at 10, 6 kPa at 20) and
    impulse `I`;
  - from them (Rankine–Hugoniot, γ 1.4) the dynamic pressure `q` = 5 ΔP² / 2(ΔP + 7 P₀), the wind
    behind the front (`shockWind`), the face-on reflection `dPr`, `Ir`
    (C_r = 2 + 6 ΔP / (ΔP + 7 P₀): 2 to 8);
  - `Ib`, the impulse on a body in the way (side-on plus its drag, C_d 1.2 · q; inside Z ≈ 1, where the
    fit's impulse dips into the fireball, held rising as Z^−1.3).
  - `o.free`: a free-air burst (more than ~2 W^⅓ over the ground: half the charge's worth).
  - `blastReach(W, key, v)`: how far a value still reaches (a grenade tears a limb off within ~0.6 m:
    bodyHarm's `BLAST.severI`).
- **What is round it**: `blastReflect(w, p, W)` the charge's worth with its image charges (each wall and
  ceiling within ~0.9 W^⅓ m adds, the nearer the more; at most ×4, a closed room);
  `blastShadow(w, p, q)` the share that reaches q past the walls between (sim/raycast.js `rayVoxels`
  through them, glass not shielding: a thin wall leaves a quarter, each 0.45 m more about a third of
  that, at least 2 %); `blastLoad(w, b, q)` the blast record b's `{ d, dP, I, Ib, wind, shadow }` at q.
- **What it does, once** (`blast`):
  - on the voxel grid: the voxels (explosions.js `blastVoxels`: thrown, cracked, the crater, trees, gas
    pipes, the fireball and its scorch, the event; under water no fire and no fragments: the dome and
    plume are [sim/shake.js's](impacts-and-quakes.md#vibration-and-pressure-waves-simshakejs)); at
    coarse voxels (h > `SHATTER.above`, 0.15 m; its numbers in src/files/rules/shatter.json, FEAT-268 (9)) a thrown block of a built thing breaks into
    `SHATTER.bits` bits of a few centimetres (sim/shatter.js `shatterVoxel`), drawn and landing as a
    clod does and not put back as blocks: a door blown in at 0.25 m shows no cubes; the crater's
    ground and a statue's pieces still fly whole;
  - the men: sim/fragments.js `throwFragments` (a cased charge's pieces, everyone's push by
    `blastLoad`'s `Ib` over his area, his throw: [fragments](destruction.md#fragments-simfragmentsjs));
    sim/bodyHarm.js `blastSever` by the same load at each limb, one shadow ray per half metre; the ears
    (sim/senses.js `bangAt`); the dust (`dustCloud`);
  - the walls' load (sim/collapse.js `markDamaged`); the AIs told; boats holed and their men hit
    (`boatSeatsBlast`); a frigate's rig; the rigid bodies; ropes and cloth (`blastLines`);
  - off the grid: the helicopters' parts, the boats, the men and you (sim/ordnance.js
    `battleConsumers`);
  - either way: the vehicles' bodies pushed (physics/vehicleCore.js `blastVehicles`; a car's dents by
    the push: physics/carCore.js `blastDents`), the cars' parts damaged by **the one `carBlast`**
    (sim/ordnance.js; a rocket's amount, scaled down under 0.25 MJ), the ground's and air's waves
    (sim/shake.js `shakeBlast`).
  - o: `{ name, owner, voxels (false: the caller breaks its own voxels and tells of it), flash, water,
    cased (false: no fragments), skipCar, ctx }`. Returns its record
    `{ p, E, W, Weff, free, R, under, name }` (the last eight in `w.blastLog`; `w.blastMs` the time spent).
- **Readers of the law alone**: sim/shake.js `overpressure`, `shockWind`, `tntOf` (the air's push on what
  it bends); sim/vessels.js `blastOverpressure` (kPa, a cylinder's inspector); fragments' `blastImpulse`.
- `&blast=x,y,z,energy` in the URL sets one off (for testing; a grenade is ~6e5 J).

#### Blasts and the ground

A blast at the ground digs a crater in loose ground (soil, sand, grass, gravel), ~0.8 m · (TNT kg)^(1/3)
across (0.4 m for a grenade), throwing the earth up and out into a rim; the island's ground is at least
0.6 m deep, so it is never holed through. Thin built-in sheet (floorboards, boards, hull plating) is torn
out further from a blast than solid construction; steel deck plate takes a rocket. The flash lasts 0.8 s
on the clock and, indoors, lights the place up without washing it out. Blasts scorch the ground and walls
next to them (`scorch` decals).

### One ray walker (sim/raycast.js)

`walkCells(h, from, d, maxT, visit, origin?)` is the Amanatides–Woo walk every voxel ray takes: every
cell the ray crosses, in order, `visit(x, y, z, t0, t1, axis)` with its way in and out and the axis it
came in across (returning true stops it). Users: ai/sight.js `traceVoxels` (lines of sight, the laser,
friendly fire, the tank's gunner), sim/wounds.js `raySolid` (bullets, fragments, the scorch, a blast's
cover) and `layerAlong` (what a round goes through: the exact length in each voxel), audio/acoustics.js
`castRay` and `occlusion` (exact lengths), physics/voxelCollider.js `rayGrid` (any grid with an origin),
sim/blast.js's shadow.

`rayVoxels(w, from, dir, max, o)` is the one with options: what stops it (`stop`: 'solid' (default),
'glass', 'water', 'fluid' or a predicate; `glass: false`); what it reports: `hit { i, t, p, n, mat }` (the
face it went in by), `layers` (every voxel crossed with its length), `thickness` (m of solid, by each
voxel's fill), `exit { t, p, n }` (`through`: it goes on through that much). People and vehicles keep
their own tests on the segment (sim/wounds.js `shoot` by the anatomy, sim/ordnance.js `firstHit`); a
round's water entry (sim/wounds.js `waterEntry`) still samples.

### One flight (sim/projectiles.js)

`stepProjectile(b, dt, o)` moves `b { p, v }` a step and returns where it was:

- a motor (`thrust`, m/s² along its way);
- the drag relative to the air (`wind`) by shape, `drag`: a round by its BC on the **G1** or **G7**
  standard projectile's drag table at its Mach number (`{ bc, law }`, k = ρ C_d π / 8 BC); a ball by a
  sphere's C_d (`{ m, d | A, law: 'sphere' }`); an arrow's (`'arrow'`); a length (`{ L }`, a
  fragment's); solved exactly over the step along its way (u' = u / (1 + k |u| dt)); or a plain `decay`
  (1/s);
- gravity (a number, or a zone's pull); the position by the new velocity or (`mid`) the step's mean.

Users: sim/ordnance.js (the helicopters' and mounted guns' rounds, rockets, a missile's coast, flares),
sim/explosions.js `stepProjectiles` (grenades, arrows and fire arrows, rockets, stones, spears),
sim/fragments.js, vehicles/ship/cannon.js `stepBall` (round shot), sim/tankGun.js (its rounds and the solution's
`dropAt`), sim/bulletFlight.js `flyRound` (G1), sim/launchers.js `rocketRange`. Penetration and ricochet
stay sim/ballistics.js's (`resolveImpact`, by material and angle). Not on it: a thrown man
([a body flung](destruction.md#a-body-flung-simflungjs)), closed-form predictions (ai/artillery.js), the
drawn debris. The rounds of sim/ordnance.js keep a plain decay (no BC given them); the wind is the
caller's to give (only the rifle's curve does).

## Limits

- A round through a man is not continued (no over-penetration); the shotgun's pellets fly as one round;
  arrows and the tank's shells keep their own models.
- The soldiers hold fire for a ricochet towards their own men but do not bounce rounds round cover on
  purpose.
- A chewed-out block falls as a broken pane does (no flying debris).
- Cases are points with a radius: they do not stand on end or roll down a slope by its angle, do not
  collide with each other or with people, and are not kicked by a foot.
- Drop and drift bend only your shots past 100 m; the bullet cam's round flies through what moves into
  its way (the hitscan on arrival decides).
- The blast's voxels are still broken by explode's speed rule (thrown past 3 m/s, steel past 8), not by
  the law's load against their strength; eardrums go by `bangAt`'s decibels, not by `dP`; the blast's
  own sound and light go by its name, not the law.

## History

[PLAN3 BN](../../plans/history/plan3-ba-bz.md#phase-bn--ballistics-ricochets-penetration-impacts-the-seas-sounds),
[PLAN3 BQ](../../plans/history/plan3-ba-bz.md#phase-bq--hail),
[PLAN3 CV](../../plans/history/plan3-ca-cz.md#phase-cv--weapons-as-things-attachments-the-sniper-first-or-third-person-a-follow-camera),
[PLAN3 EF](../../plans/history/plan3-ea-en.md#phase-ef--one-blast-one-ray-one-projectile).
