# Impacts, vibration and earthquakes

One model for every collision (force, damage, shockwave), one shared field for what shakes the ground and
pushes the air, and nature's big forces (earthquakes, meteor strikes) built on both.

Main files: `sim/impact.js`, `sim/crush.js`, `sim/shake.js`, `sim/quake.js`, `sim/meteors.js`,
`sim/nature.js`, `sim/groundEdit.js`, `render/debris.js`, `render/loose.js`, `render/natureFx.js`.

## Impacts: force, damage, shockwaves

`sim/impact.js` handles every blow: a kick, a punch, a judo throw, a soldier landing from a drop or a
roll, a body falling, the dragon landing or stamping, a drum it threw hitting the ground, a jet crashing,
a car door slamming, a fragment hitting a wall. From the masses (reduced mass μ), the closing speed v and
the two materials it computes:

- the impulse J = μ(1+e)v (restitution e from the materials' hardness and damping);
- the energy ½μv²;
- the contact time (Hertz contact of the two materials: tens of µs steel on steel, ~0.1 s flesh on
  soil; a roll spreads a landing over ~0.35 s);
- the mean force F = J / t.

What follows from those:

- blunt trauma to a person: logarithmic in the energy, more to the head, less through armour and in a
  long contact; landing on your feet is harmless up to ~6.5 m/s;
- a stagger or knock-down by the change of speed (0.6 / 1.5 m/s);
- loose objects knocked flying, voxels crushed (`sim/crush.js`);
- from ~4 kJ, a **shockwave** through the ground of radius 0.25·E^⅓ m (a dragon landing ~10 m, a jet
  crash ~60 m): a ring of dust and clods (`render/debris.js`), people near it staggered (knocked down
  close in), loose things jumping (`render/loose.js`), the camera shaking with distance (`shakeAt`).

Every impact is an event `{ type: 'impact', force, impulse, energy, materials, db, ... }`; a big one also
a `shockwave`.

    impact(simOrWorld, { pos, normal, mass, velocity, massB, materials: ['flesh', 'soil'], scale, contactTime, source, target, zone, kind, effects })
    computeImpact(o)                                   // the physics only (the rig's readout)

**Force ×**: every impact's closing speed is multiplied by its act's and its object's Force × (impulse
and force scale with it, energy with its square). Each act with a contact declares it in
`rig/objects.js` `ACT_IMPACTS` (`{ t, part, material, target, v }`: when in the act, which body part,
what it hits). The Rig stage measures the part's speed off the animation, takes its share of the body's
mass (`PART_MASS`: a fist ~5 %, a foot ~12 %, a landing body all of it) and shows a **force
indicator**: the force in N on a bar, impulse, energy, contact time, damage, knock-down, shockwave
radius and dB, an arrow at the contact and a ring for the shockwave, Force × sliders for the act and the
object, and (Sound on) the sound. The dragon's impacts come from its own code (`ai/dragon.js impactOf`:
landing, stamp, crash, falling dead), the jet's when it reaches the ground, a car door when it slams. In
the world editor the dragon, the squad and the enemies have a *Force ×* parameter.

Wired in the world: the dragon's landings, stamps and crashes; the jet crash (`sim/jetDamage.js`);
parkour drops, vaults and rolls (`ai/squad.js`, `ai/enemies.js`, your own in the walk-through); a man
falling dead; debris hitting people (`ai/enemies.js`) and walls (`sim/vessels.js`); whatever the dragon
throws (`ai/dragonAir.js`).

What a blast does to the ground (craters, thin sheet torn out, the flash) is in
[ballistics-and-blasts.md](ballistics-and-blasts.md#blasts-and-the-ground). Things breaking and being
marked by a blow (crates, pots, panes) go through [one collision rule](destruction.md#one-collision-rule-what-breaks-and-what-is-marked-simcontactjs).

## Vibration and pressure waves (sim/shake.js)

One shared field, `w.shake`, of what shakes the ground and pushes the air, sampled by everything that
shows it. **Sources** are gathered from the vehicles ten times a second: a tank (or a truck over 3.5 t)
moving, a helicopter with its rotor turning, a jet. **Blasts** are added by `explode()`
(sim/explosions.js) and `battleBlast()` (sim/ordnance.js) through `shakeBlast(sim, p, E)`, and by a
supersonic jet's boom.

- **The ground**: peak particle velocity of surface waves, PPV(r) = PPV0 · √(r0/r) · e^(−α(r−r0)),
  r0 = 10 m, with Bornitz's loss α = π f η / c of the ground at both ends (`GROUNDS`, by the column's top
  material: rock c 1500 m/s η 0.02, hard ground 600/0.04, soil 250/0.06, sand 180/0.1, mud 100/0.15).
  A tank at 10 m: ~0.3 + 0.28 v mm/s (~3 mm/s at 9 m/s; idling 0.3) at 6 + 0.4 v Hz; a truck by its
  weight; a helicopter's blade beat through the air, 0.5 mm/s under a low one, fading with height; a
  jet ~1.2 (v/250)² mm/s, fading with height. A blast: the USBM law PPV = 1140 (r/√W)^−1.6 mm/s (W kg
  of TNT = E / 4.6 MJ), its front running out at the ground's c, a sharp rise and a 0.35 s decay.
  `groundShakeAt(w, p)` sums them (root of squares) and names the strongest.
- **Felt and heard**: ~0.1 mm/s standing, 0.04 lying (`feels(w, p, { prone })`: the way to it and its
  kind). Each moving source puts a `'rumble'` noise in `w.noises` once a second carrying its felt range
  (`feltRange`), so the listening AI (ai/perception.js `hears`) hears it as it feels it: a tank on soil
  is felt ~200 m off (further on rock, less on sand), behind a hill or a wall, before it is seen.
- **The camera**: `cameraShake(w, p)` (0..0.6, from log₁₀(PPV / 0.3 mm/s)) feeds player/walk.js's shake,
  next to the impacts' `shakeAt`.
- **Loose things** (`w.loose`): past 2 mm/s they rattle (`o.rattle`) and creep a few mm a second (a cup
  more than a crate); past 50 mm/s (a blast close by) they hop (`w.thrown`).
- **Dust**: shaken up round a heavy vehicle on dry ground, blown out from under a rotor (flakes into
  `w.debris`, drawn by render/debris.js).
- **The air** (`airShakeAt`, also inside sim/airAt.js `airAt`, so leaves, litter, sand and rain feel
  it):
  - a rotor's wash: induced velocity vi = √(m g / 2ρA) (~10 m/s for 5.2 t on an 8 m rotor) down under
    the disc, turned out along the ground in ground effect as a wall jet, 1.4 vi (R/r) at the ground,
    ~0.25 r + 2 m thick, weaker the higher it hovers (e^(−h/2R));
  - a jet's wake: down and out from its path of the last three seconds, dying in about a second;
  - a blast's air wave: Sadovsky's overpressure ΔP = 95/Z + 390/Z² + 1300/Z³ kPa (Z = r/W^⅓) and the
    wind behind the front by Rankine–Hugoniot, over a few tenths of a second, then a little suck back.
- **A sonic boom** (a jet over 0.98 Mach, every 2 s): ~2 kPa under one at 100 m, ~70 Pa at 10 km
  (∝ h^−¾); windows within the carpet rattle (`W.rattle`, past 50 Pa), a pane breaks past 1.5 kPa
  (sim/windows.js `breakPane`); the two cracks and the windows' rattle are played by audio/sound.js
  (`plant`, kind `'boom'`).
- **Over water**: a rotor's wash within four rotor radii of the water blows a ring of spray just beyond
  the disc (`w.shake.fx` `'wash'`), ripples running out (`w.splashRings`) and white water under it
  (`w.splashFoam`); a jet under 30 m over it leaves a trail of spray.
- **In the water** (a blast in or a little over water: the sea or a pond's voxels): the dome (surface
  lifted white, radius ~1.6 W^⅓ + 0.6 depth), then the plume (~9 W^¼ m, later the deeper it was), two
  rings (a long one, λ ~ 4 W^¼, that runs on to the shore, and a short steep one), the foam, the whump
  (audio: the cetaceans' splash sound). Fish within ~6 W^⅓ are stunned (sim/fishSchool.js: still,
  drifting up for 4–60 s by how near), schools round it scatter. Waves are sent at the shore (16 ways
  out to where the water ends, arriving at the long ring's group speed): foam and spray thrown up the
  beach there (`'blastSurge'` events).
- **Cost**: quiet, every sampler returns at its first line (~40 ns a call); busy (a tank and a rotor)
  ~200 ns a sample; `stepShake` gathers ten times a second, nothing per voxel.

<a id="wing-beats-stir-the-air-feat-364"></a>

### Wing beats stir the air; the air blows over water (FEAT-364)

**Wing beats** (sim/wingWash.js; the numbers in src/files/rules/wingWash.json): a flyer holds its weight W up by
throwing air down, so by momentum over its wing disc A = π (span/2)² the air under it goes down at
vh = √(W / 2ρA) when it hovers; flying on at V it meets more air and needs less (Glauert:
vi² = (√(V⁴ + 4 vh⁴) − V²) / 2); on the downstroke it carries more than its weight (vi × √share, the share its
lift's now over its weight). The dragon (3 t, an 11 m span) hovering: ~11 m/s, as a helicopter's rotor; a golden
eagle ~2.3, a pigeon ~2.0, a gull ~1.6, a sparrow ~1.3 m/s.

- **One source a flyer**, gathered every 0.1 s into `w.wingSrc` and taken into the shake field with the rotors
  (`air: { type: 'wing', R, vi, kH }`): the same wall jet out along the ground, 1.4 vi (R/r), weaker the higher it
  flies (kH = e^(−alt/2R)), so `airAt` has it and with it the sand, the dust, the falling rain and snow, the grass
  and the trees. No tremble (its PPV is 0).
- **The dragons and phoenixes** by their rig files' `flight` block (sim/flyerLift.js `flyerBeat`: their mass, and
  their lift clip at their own beat's phase: the downstroke 1.9 × the weight, the upstroke a quarter); their span
  in the rules (`kinds`, × the dragon's k). In the air only: standing they push nothing.
- **Birds** by their species (sim/animals.js `birdWing`: kg, span, their beat now); a bird beating no faster than
  3 a second pulses with its downstroke (1 + 0.8 cos 2π phase), a faster one is its mean; taking off × 1.3,
  landing × 1.25. **A flock** in the air is one source: their weights over their discs' summed area, round their
  middle (a pigeon flock of 20: R ≈ 1.45 m).
- **The wake lands behind**: shed at its height, it reaches the ground alt / vi later, so the wash's middle lags
  the flyer by its speed times that (at most 2.5 s).
- **Small does nothing**: a flyer whose vi × kH is under 0.6 m/s is no source (a sparrow taking off 30 cm up: ~0.4).
- **The cloud** (`washDust`): off dry loose ground under a wash whose peak at the ground 1.4 vi kH passes 2 m/s,
  kg = 0.0006 × πR² × (U − 2) a second (at most 0.15 kg a gathering) into the dust volume (sim/groundDust.js
  `raiseDust`, its ground's colour), carried out by the wash itself; powder snow (sim/snow.js's field) the same,
  white, while the air is under +1.5 °C; none off water, mud or ground wet with rain. The dragon taking off 2.5 m
  over sand: up to 0.15 kg a tenth of a second and the sand moving under it (sim/sand.js reads the air under a wash
  even where the air grid sleeps); a pigeon flock landing on a dusty square: a few grams; a sparrow: none.

**The air over water** (sim/airOverWater.js): every 0.1 s the air's speed half a metre over the water
(sim/wind.js `windAt` with its gusts and the field's push) is sampled on a 7 × 7 grid round each wash over water
(2 to 4 of its radii) and round the eye (24 m), the weather's mean wind taken off (its own ripples are the
water's wind already). Each sample's disturbance d = (U − 0.8) / (10 − 0.8), clamped to 0..1 (none in still air,
ripples from Beaufort 1, the water roughened all over by 10 m/s), is summed into a patch: its middle, reach and
peak, and the way the air blows over it (out every way from its middle: a wash). The air strong over all the
water round the eye (a gust) is the whole surface. At most four patches go to the water's shaders
(render/shakeFx.js → `WATER_UNIFORMS` `uWAir`, `uWAirD`: eight uniform vectors, no texture: the sea is at its
texture units' limit): render/waterOptics.js `wAirRipples`, inside `wShakeRipples`, so the sea, the ponds, the
rivers and the puddles all show it: fine crests across the air's way, running with it, gathered into cat's
paws by a slow noise carried downwind, rings running out under a wash. Past 8 m/s spray is lifted (a
`'wash'` in `w.shake.fx`, render/shakeFx.js `spawnWash`, every 0.3 s a patch; a rotor keeps its own ring above).
Nothing is sampled where nothing strong blows and no eye looks. test/wingWash.test.js.

**In the air grid's own cells** (sim/wingAir.js, WP-WINGWASH2; the numbers in the rules' `grid` block): every air
step, after the wind hoses and jets (sim/air.js `stepAir`), each wing source's wash (the same law: sim/shake.js
`washAirAt`) is added into the velocity of the awake air cells under and round it, so what the grid itself carries
(smoke, steam, hot and tear gas, by its advection) and what reads its cells (the foliage inside the grid) moves with
it. The grid's velocity is laid afresh each step, so the push never builds up. **Bounded**: each source's push in a
cell at most 20 m/s, out to 20 m (and 7 of its radii), the column under its disc up to 16 m, beyond the disc only
the wall jet, 1.2 of its thickness (0.25 r + 2 m) deep and none under 0.3 m/s. **Decaying**: a source gone (landed,
climbed out of its ground effect) keeps pushing for 0.25 s, then fades as e^(−t / 1.2 s), dropped under 5 %. Its
cells are woken (sim/activity.js `wingMarkR`). **Not counted twice**: the cells written are marked; `airAt` leaves
the field's `'wing'` push out where a cell is marked and awake (`wingCarried`) and adds it on read everywhere else
(outside the grid, in sleeping cells, above the column). The dragon 2–14 m up on 0.5 m air cells: 35 000–80 000
cells, ~2.5–4 ms a CPU air step, only while it is low.

**With the air on the GPU** (sim/gpu/airPush.js, WP-WASH4): the GPU's velocity kernel (sim/gpu/airKernels.js
`velocity`) lays each cell's velocity afresh and then adds a pushed velocity, 3 a cell (GEOM's `SUCK` slot, flag
`FLAG_SUCK`: once only a vacuum's suction through a hull breach). Before each GPU air step (sim/gpu/gpuAir.js `step`,
the WebGPU render path's render/tslAir.js too) the wings' push (`stirWingAir(w, into)`) and the trailing vortices'
(`stirVortexAir(w, into)`) are written into `w.airPush` instead of vx, vy, vz, the vacuum's suction under them, and
it goes up with the other mirrored arrays (sim/gpu/airLayout.js `pushedOf`: only the blocks that changed). So the
GPU grid's smoke, steam and gas move with the wings and swirl with their vortices as the CPU grid's do, bounded and
decaying by the same rules (20 m/s a cell, held 0.25 s then faded; the vortices' 30 000 cells a step). The cells
written are marked the same, so `airAt` does not add the push again there (the GPU's velocities come back a step
or two late, inside the marks' 0.5 s trust: render/tslAir.js reads them every 2nd step, gpuSolvers.json). Only the cells written last step are cleared (not all of a big grid); a world
where nothing flies makes no push and the kernel adds none.

**The snow blown by a wash** (sim/snowDrift.js `washDrift`, with its sweep once a second; the rules' `snow`
block): round each rotor's or flyer's wash over the snow (within 16 m and 5 of its radii) the air is read over each
column (`airAt`: the grid's wind with the wings' push written in it), 0.5 m over the snow; where its friction speed
passes the snow's threshold the flux it carries (Pomeroy & Gray, Tabler, as the sweep's) is taken off the column (at
most half its snow) and laid where the air along its way no longer carries it (marched a column at a time, at most
6 m): the powder scoured from under the dragon and banked in a ring round it, its mass kept, even in a calm (the
sweep's early way out in a calm keeps the wash's cells drawn blowing). At most 20 000 columns a wash a time.

**The scene**: [dragonWash](../../../public/examples/scenes/dragonWash/dragonWash.scene.json) (`?project=dragonWash`):
a cold still plateau, dry sand on its west half and 30 cm of powder snow on its east, a dragon taking off from the
sand at once, landing on the snow (~7 s), resting, and flying back (~50–60 s). test/wingAir.test.js.

**The trailing vortices in cruise** (sim/wingVortex.js, WP-WASH3; the numbers in src/files/rules/wingVortex.json):
a flyer cruising (faster than 4 m/s: a dragon or phoenix in the air, a bird flapping, gliding or soaring) sheds two
counter-rotating vortices from its wingtips, rolled up b0 = (π/4) span apart, with the circulation
Γ0 = m g / (ρ V b0) (Kutta-Joukowski): the dragon at 20 m/s ~140 m²/s, an eagle ~1.7, a gull ~0.7, a pigeon ~0.4,
a songbird or a starling under the 0.3 m²/s floor (none). Between them the air goes down, outside them up. The pair
sinks under its own induction at w0 = Γ0 / (2π b0) (the dragon's ~2.6 m/s), each line a Lamb-Oseen vortex
(v = Γ / 2πr · (1 − e^(−r²/rc²)), rc = 5 % of the span, at least half an air cell in the grid); the circulation
decays as e^(−t / 2.5 t0) (t0 = b0 / w0), dropped past 8 t0 (at most 40 s) or under 0.1 m²/s. Near the ground its
mirror images slow the sinking and spread the pair apart (point vortices with their images); the weather's wind
carries it. **As segments**: each cruising flyer sheds one pair every 0.2 s (V · 0.2 s long, triangular weights so
the pieces join), at most 96 alive in the world (the oldest dropped), from at most 8 flyers (the strongest trails):
nothing at all while nothing cruises. **Felt by the air grid as the downwash is**: written into the awake cells each
air step after the wings' wash (sim/air.js → `stirVortexAir`; at most 30 000 cells looked at a step, the newest
segments first), so the grid's smoke and gas swirl with it; `airAt` adds it on read wherever a segment is not written
in (cells asleep, outside the grid, over the budget), so the dust (sim/groundDust.js), the sand
(sim/sand.js) and everything reading the air feel it too; and its footprints within 1.5 b0 of the ground (at most 6)
are washes for the snow drift (sim/snowDrift.js `washDrift`, type `'vortex'`). ~0.8 µs an `airAt` call with a
dragon's trail about; ~2–3 ms a CPU air step with every cell awake. test/wingVortex.test.js.

**Off the ground: the rebound** (`groundStep`, WP-WASH4; the rules' `ground` block): once a vortex has sunk within
0.6 b0 of the ground, the boundary layer under it separates and rolls up into a **secondary vortex** of the opposite
sign (Harris & Williamson 2012), up to 0.5 of its circulation, rolling up as 1 − e^(−t / 0.25 t0) and decaying as
e^(−t / 3 t0) on top of the primary's own decay. It is held where the large-eddy simulations find it, outboard of the
primary by 0.4 of its height and at half its height (Holzäpfel & Steen 2007's parameterization, the D2P/P2P
ground-effect model): left to orbit freely, a point secondary swings over the primary within a fraction of a turn and
pushes it down instead. The primary moves as a 2-D point vortex with a Lamb-Oseen core under its partner, the
secondaries and all their mirror images, in the ground (z → −z, −Γ) and in the pair's middle plane (y → −y, −Γ)
(`crossVel`; without a secondary exactly `pairMotion`), in substeps that move it no more than a tenth of its height
(at most 8 a step): it stops sinking, climbs back a little and spreads; as the secondary decays it settles again. The secondary swirls the air too (`segAt`: two more lines, the other way round, with their images), so
the grid, `airAt` and the snow drift feel it.

**Far from the ground: the Crow instability** (`crowStep`, WP-WASH4; the rules' `crow` block; Crow 1970): in cruise,
more than 2 b0 over the ground and no secondary vortex, the pair's sinusoidal displacement along the trail
(wavelength 8.6 b0, in planes 48° from the horizontal: in towards each other and down together) grows as
e^(0.83 t / t0) from the air's turbulence (a seed of 1 % of b0, more by 0.4 % a m/s of wind, at most 10 %); each
segment carries its phase by its place along the trail and its amplitude, so its spacing and height in the air
(`bA`, `yA`) are the pinch's there. Once the inward part reaches the gap between the cores the lines touch (in calm
air ~5 t0: the dragon's after ~17 s, ~45 m lower) and the trail pinches into rings: the amplitude is held, the
lines meet at the pinches (their far field all but cancelled there) and stand apart between, and the circulation
from then decays as e^(−t / 0.6 t0), faster than the pair's own. Still at most 96 segments alive, from at most 8
flyers.

**On the Rig's stage** (rig/rigWash.js, WP-WASH3; the rules' `rig` block): a flyer on the stage (the dragon, the
phoenix: their rig/flyerEnv.js adapters, now with their `span()`; a bird of the library standing in, WP-WASH4, below) flying in the workbench's environment pushes the
stage's ground as in the world, by the same source (sim/wingWash.js `washSource`, its weight by the environment's
gravity, its air's density) and the same wall jet (sim/shake.js `washAirAt`): View › Ground's soil (else the stage's
dust) puffed up and blown out along the ground (dust and sand a cloud, powder snow, grass its leaves; mud and wet
ground nothing, rain wets it), spray off the sea past 8 m/s. Only on land, on the sea or in a custom environment
with gravity and air (none in the air, none in space), only while it flies (not limp, not frozen); nothing is done
for what does not fly. rig/rigBench.js `stepWash` draws the puffs in its sprite burst (`emitWash`), `washState()`
for a readout. The helicopter's rotor is not a wing (no `span`): no wash on the stage.

**A bird standing in on the Rig** (rig/birdFlyer.js, WP-WASH4): an animal of the library whose species is a bird
(a gull, a crow, an eagle, a pigeon, a songbird, …: public/library/models/animal.json `kind: 'bird'`) playing one of its air clips
(rig/standIn.js `birdAirAct`: fly, wingbeat, take off, land, glide, soar; held or on the ground none) has a
wash-only flyer adapter (`T.washFlyer`, not `T.flyer`: the stage's flight by the environment stays the rig files'
flyers'): its mass and span its species' at its size (sim/animals.js `birdWing`), its lift's share as the world's
birds' (sim/wingWash.js `birdLift`: × 1.3 taking off, × 1.25 landing, a slow beat pulsing with its downstroke),
its body at its shoulder's height over the stage's floor. Beating on the spot it hovers there (its speed from its
place: none); gliding or soaring its wings only carry it flying on, so it flies at its species' speed (Glauert: all
but nothing at the ground). The rest is the dragon's and the phoenix's: rig/rigWash.js `stepRigWash` (its `share()`
and `vel()` hooks), its puffs in the stage's own frame (`frame()` null). By its species: an eagle taking off
~4 m/s at the ground (dust puffed), a pigeon ~2, a songbird ~1.4 (none).

**Left**: the weather's drift sweep (sim/snowDrift.js) still by the weather's one wind (the wash's snow goes its own way beside
it); the sand (sim/sand.js) already reads `airAt`; the patches' ripples are drawn, not a wave field (no waves that
run on after the air has gone); the trail's rings after linking are the pinched pair's lines, not ring vortices of
their own (no rings drifting on their own way); a bird standing in on the Rig flies on the spot (no flight of its own
round the stage), its trailing vortices not on the stage.

## Earthquakes and meteor strikes (sim/quake.js, sim/meteors.js)

Nature's forces start from a Story action (an edge's `action`: story/runner.js), the editor
(⛰ Terrain → 🌋 Nature's forces, where the view looks) or `natureAction(sim, { … })`
([sim/nature.js](../../../src/sim/nature.js)). Their state is `w.nature`, stepped every simulation step,
costing nothing while none is on. Ground columns they change go through
[sim/groundEdit.js](../../../src/sim/groundEdit.js): the terrain is a shell of voxels, so a lowered
column gets its shell laid again under its foot (no hole ever opens through the ground), a raised one
grows.

### An earthquake

`{ earthquake: { magnitude, epicentre: [x, z], depth (km), duration, undersea } }`

- **Ground motion** is a source in the vibration field (sim/shake.js `QUAKE`, `quakePgv`, `quakePgvAt`):
  peak ground velocity on rock log10 PGV (cm/s) = 0.73·M − 1.6·log10 R − 1.4 (R hypocentral distance,
  km; the form of Joyner and Boore's relations: ~14 cm/s at 14 km from an M 6, ~70 from an M 7), times
  the ground's amplification (rock 0.8, gravel 1, soil 1.4, sand 1.7, mud 2). Intensity by Wald et al.
  1999: MMI = 3.47·log10 PGV + 2.35 (VI ≈ 11 cm/s, VIII ≈ 43). The waves arrive by distance: P waves at
  R / 6 km/s (a quarter of the shaking), S waves at R / 3.5 km/s with a strong phase of
  2.5·10^(0.33(M−4)) s (~11 s for an M 6, ~24 for an M 7), then dying away. Everything that feels
  vibration feels it: `groundShakeAt` (kind `'quake'`), the camera (player/walk.js; the orbit camera:
  render/natureFx.js), grass and trees trembling (`shakeView`), loose things rattling and hopping past
  50 mm/s, the AI's rumble.
- **Fissures** (MMI ≥ 7.6): wandering cracks square to the line to the epicentre, a voxel or two wide
  (wider in the middle), 0.4–3 m deep by intensity, opening along their length through the strong
  phase; dust where they break.
- **Landslides** (MMI ≥ 6): loose ground stands up to its static angle (repose tan φ: sand 0.6, soil
  0.75, gravel 0.8, plus cohesion and roots: soil +0.6, turf +0.9). Shaken at a peak acceleration k_h
  (g, ≈ PGV / 100 cm/s, at most 0.8) it holds only the pseudo-static slope
  (tan φ − k_h) / (1 + k_h·tan φ). A steeper column (measured over two columns; never one gentler than
  37°: Newmark's block moves a limited way, it does not flatten) sheds its top voxel downhill a step or
  two, by how much it is over, only onto ground (not into a pond, onto a roof or a car). Trees, cars and
  boats are shaken, not cracked.
- **Buildings**: each built voxel (not ground, plants or water) cracks while the shaking at it is over
  what its material stands (`SEISMIC`, cm/s: plaster 18, brick 28, stone 32, concrete 60, timber 85,
  steel 160), faster the more (`w.crack`). Cracked through, brittle stuff crumbles out as a fragment and
  the rest breaks loose (F_FALLING) for the support check to bring down what it held. A part coming
  down while the ground shakes topples out (thrown by the sway at its height), not cell by cell. Panes
  break past 22 cm/s. An eighth of the solids is looked at a pass (each voxel every 2 s), four passes a
  second.
- **People** (`w.enemies`): past V a shout; past VI they stumble (a stagger, sim/impact.js
  `knockBack`); past VIII they fall. Indoors (something over their heads) they take cover while it
  shakes (`e.coverQuake`), then run out to open ground (`e.refuge`; ai/enemies.js runs them there, as
  for the tsunami's high ground and the tornado's way out).
- **Aftershocks**: Båth's law (the largest ~1.2 under the main shock), Gutenberg–Richter below it, up
  to six, timed as Omori's 1/t over the next 15–240 s.
- **Under the sea** (epicentre over the sea, or `undersea`): an M 6.5 or more raises a tsunami
  (sim/tsunami.js: [weather-sky-water.md](../weather/nature-forces.md#natures-forces)),
  height 1.5·10^(0.5(M−7)) m.

### A meteor strike

`{ meteor: { at, size (m), speed (km/s at the ground), angle, heading } }`: a stony-iron body
(5000 kg/m³) slowed to a few km/s at the ground, E = ½·m·v² (a 0.5 m one at 3 km/s: 1.5 GJ, ~320 kg of
TNT). Its fireball comes down over 2.6 s from 1.6 km up (render/natureFx.js; its flash light is kept in
the scene, dark until used, so showing it recompiles no shader), then:

- **the crater**: a simple bowl of radius cbrt(E / 4.6 MJ) m (as sim/explosions.js digs: ~7 m for the
  0.5 m body), 0.35 of it deep; 45 % of what it digs thrown out as ejecta (fragments flying out and up
  at √(g·R)·(1..1.9), landing round it), the rest heaped into a raised rim (highest at its edge,
  ~0.12 R); the floor glowing hot and charred;
- **the blast** (sim/explosions.js `explode` at about twice the crater's radius: fireball, flash, what
  it throws, lights and breaks), its waves through ground and air (sim/shake.js `shakeBlast`), people
  round it knocked down (sim/impact.js `shockwave`);
- **fires** lit round it (six spots 1.1–2.6 R out: grass and trees catch).

How much a strike may throw at the page in one step is capped: see
[the meteor strike's load](destruction.md#the-meteor-strikes-load).

A shower `{ meteorShower: { duration, rate, strikes } }` and a comet `{ comet: { az, alt, tail } }` are
in [weather-sky-water.md](../weather/sky-and-clouds.md#the-night-sky-eclipses-stars-planets-meteors-the-aurora).

### Cost and tests

- Nothing without them. A quake: the columns (a quarter a pass) and an eighth of the solids four times a
  second, ~2–15 ms a pass in the test worlds (node); a strike's crater once.
- [test/quake.test.js](../../../test/quake.test.js): shaking by magnitude, distance and ground, arriving
  late, dying away; fissures and slides (none from a weak far one); a brick tower down and a steel one
  standing; aftershocks; people stumbling, taking cover, running out.
  [test/nature.test.js](../../../test/nature.test.js): a meteor's crater, rim, ejecta, blast and fires;
  the Story's actions.

## Limits

- A quake's building damage is by material, not by the structure's shape (no storeys, no resonance; a
  timber frame and a timber wall alike); buildings do not visibly rock, only the ground's tremble shows.
- Fissures are lowered columns, not a fault's offset; slides move voxels a column at a time (no flowing
  mass with speed); cars are not shaken.
- A meteor's crater is a simple bowl (no central peak); its ejecta are the voxel debris, not a ray
  pattern.

## History

[PLAN3 CY](../../plans/history/plan3-ca-cz.md#phase-cy--vibration-and-pressure-waves-the-ground-shaken-the-air-pushed-the-water-struck),
[PLAN3 CZ](../../plans/history/plan3-ca-cz.md#phase-cz--natures-forces-earthquakes-tsunamis-tornadoes-and-dust-devils-meteors-and-comets).
