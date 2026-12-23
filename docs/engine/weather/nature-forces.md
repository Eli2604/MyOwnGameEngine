# Nature's forces on the water and in the air: shaken water, tsunamis, tornadoes, meteors and comets

The shake field on the water and the plants (rotor wash, a jet's pass, blasts in the water), and the forces
started from the Story: tsunamis, tornadoes and dust devils, meteor showers and comets. Earthquakes and meteor
strikes are in [physics and sound](../physics/impacts-and-quakes.md#earthquakes-and-meteor-strikes-simquakejs-simmeteorsjs).

History: [PLAN3 CY](../../plans/history/plan3-ca-cz.md#phase-cy--vibration-and-pressure-waves-the-ground-shaken-the-air-pushed-the-water-struck),
[CZ](../../plans/history/plan3-ca-cz.md#phase-cz--natures-forces-earthquakes-tsunamis-tornadoes-and-dust-devils-meteors-and-comets).

## Shaken water and blown leaves

sim/shake.js, render/shakeFx.js. The shake field
([physics and sound](../physics/impacts-and-quakes.md#vibration-and-pressure-waves-simshakejs)) on the water and
the plants:

- **Ripples**: the ground's tremble under still water: fine rings from each source and the standing ripples of
  the shaken water, as strong as the PPV there (`uWShake`, render/waterOptics.js `wShakeRipples`, inside
  `wSplashRings`, so the sea, the inland water and the voxel water draw them; the rain puddles add them to their
  rain rings). A tank going by sets a pond shivering; a blast's wave crosses it.
- **Rotor wash on water**: a helicopter within four rotor radii of the water blows a ring of spray out from just
  beyond its disc (drops torn off and flung out, the mist they make blown further: render/shakeFx.js
  `spawnWash`, into the splashes' particle pool of render/cetaceans.js), ripples running out every half second,
  a disc of white water under it. A jet under 30 m over the water leaves a trail of spray.
- **A blast in the water** (a shell, a bomb, a depth charge; `explode` or `battleBlast` with its point in or
  just over the water): the dome (the surface lifted white over it, a quarter of a second and more the deeper),
  the plume through it (drops thrown up to ~9 W^¼ m and falling back, mist off its top and a base surge round
  its foot), the rings (a long one that runs on to the shore, a short steep one), the foam, the whump; the fish
  within its reach stunned, drifting up still for up to a minute, the schools round it scattered
  (sim/fishSchool.js); the waves reaching the shore throw foam and spray up the beach there.
- **The plants**: the field's four strongest sources near the eye go to the grass, the fur of blades and the
  trees' shaders (`SHAKE_GLSL`: `shkLean`, the push out from a rotor's wash, a jet's wake or a blast's front,
  gusting, springing back; `shkTrem`, the leaves shivering and the blades quivering with the ground). The air's
  push is also in `airAt`, so the gust strips leaves, the litter on the ground is whirled up (sim/foliage.js)
  and dry sand blown (sim/sand.js) under a hovering helicopter.
- **Scenes**: `?scenario=shakeLand` (a tank past a pond among trees), `?scenario=shakeSea` (a helicopter hovering
  off a beach; `&blast=x,y,z,energy` under the sea level for a charge in the water).

## Nature's forces

[sim/nature.js](../../../src/sim/nature.js): started from the Story, the Terrain editor's Nature's forces or
`natureAction`; nothing runs while none is on.

### A tsunami

[sim/tsunami.js](../../../src/sim/tsunami.js). `{ tsunami: { height (m over the mean sea level at the shore),
from: [x, z], delay } }`, or an undersea quake of M 6.5 or more, on the world's sea (w.sea; its way from where it
comes, or from the sea's columns to the land's):

- **draw**: the trough first (a leading depression): the sea's level falls by ~0.7 of the height over 18 s
  (`w.seaSurge`, added to the tide by sim/seaState.js: the ocean, the boats, the run-off's sea columns all
  follow), baring the seabed of the shallows; the people who see it run for high ground;
- **run**: the crest comes in as a bore, its front at √(g·(d + A)) over the sea and ~1.4·√(g·A) slowing up the
  land; behind it the water stands at the run-up line, A over the mean level at the shore falling off inland over
  45 m of flat ground per metre of height, its crest at the front; it floods only what is lower than that line
  and joined to the sea through flooded ground (a flood fill from the sea's own columns: a hollow behind a ridge
  higher than the wave stays dry); the sea itself set up by half the height;
- **hold, drain**: 6 s at its height, then 40 s running back out (the flow reversed); what stays in the hollows
  (up to 0.3 m) and a wet film is handed to the run-off sheet (sim/rainPuddles.js, sim/runoff.js), which runs it
  on down to the sea or soaks it away.

The flood per column (`T.depth`, `T.speed`: + inland) is read by `floodAt(w, x, z)`. It sweeps people off their
feet past d·u ≈ 0.6 m²/s (or 1.4 m deep) and carries them; loose things under 400 kg float with it; boats ride
the sea's level and are carried inland on the flood and left aground where it leaves them; what is built near
its front breaks past the flow's momentum flux d·u² (wood ~8 m³/s², brick 25, concrete 60): thrown along with
it. Drawn by render/natureFx.js: the water over the land at its depth (a heightfield, brown-green with silt,
white where it runs fast and shallow: the bore's front, the broken water); the sea drawn back is the ocean at its
level.

### A tornado and dust devils

[sim/tornado.js](../../../src/sim/tornado.js). `{ tornado: { at, strength (EF 0..5), heading, travel, life,
radius } }` and **a dust devil** (`{ dustDevil: { at } }`, or by itself): a wind hose (sim/stirrers.js, the water
vortex's kin in the air: a Lamb–Oseen vortex, inflow along the ground, an updraft in its core) put into
`w.stirrers`, so it is in the air model's velocities (sim/air.js `stirAir`): the fire, the smoke and the hot gas
follow it, and everything that reads sim/airAt.js (the foliage, the litter, the sand, the flames' lean) feels it.
Its funnel of dust and condensation is render/stirrers.js's.

- **Strength**: the Enhanced Fujita scale's 3-second gusts round its core: EF0 33 m/s (core 15 m) … EF5 95 m/s
  (55 m); a dust devil 12 m/s round a 2–4 m core, 25–55 m high.
- **Path**: a heading that wanders (a random walk) and drifts with the weather's wind, at 12 m/s (a dust devil
  3), spinning up over 4 s and dying over its last 8; gone when it leaves the world.
- **What it takes up**: drag ½·ρ·C_d·A·u² (and its updraft's under it) against the weight: a man (80 kg, 0.7 m²,
  C_d 1.2) is dragged off his feet past ~30 m/s and lifted past ~35, a car (1.5 t, 4 m², 0.8) slides past ~50 and
  is lifted past ~65 (the EF scale's "heavy cars lifted" at EF3), a lorry or a tank hardly ever. Lifted, a man
  goes round with it and up for 2.5–5.5 s, then is thrown out along the wind (a body in the air: sim/thrown.js,
  his landing his harm); a car comes down crashed where its throw takes it. Light loose things are whirled by
  sim/stirrers.js (the same drag, against their weight): a crate goes up, a drum stays.
- **Damage**: four times a second the columns under it and round it (1.6 core radii): what is built and the
  trees' crowns past what each stands (`TORNADO.cap`: leaves 22 m/s, shingles 35, timber 48, brick 70, concrete
  90, steel 110) torn off and thrown with the wind; dust whipped up.
- **People** near it run from it, away and into the open.
- **Dust devils** by themselves: on a hot (≥ 30 °C), dry (humidity ≤ 0.35), sunny, still (≤ 6 m/s) afternoon
  (11–18 h), over dry bare ground (sand, soil, ash), a chance every 5 s, two at most.

### Meteor showers and comets

[sim/meteors.js](../../../src/sim/meteors.js); the sky's own visual meteors are sim/nightSky.js's
([the sky](sky-and-clouds.md#falling-stars)). A shower `{ meteorShower: { duration (s), rate (a minute), strikes,
radiant: { az, alt } } }` sends streaks across the sky away from its radiant (drawn by render/natureFx.js on the
sky round the eye) and, rarely (`strikes` over its whole length), one that reaches the ground: a strike
([physics and sound](../physics-and-sound.md)). A comet `{ comet: { az, alt, tail (°) } }` (`false`: gone) stands
in the sky (sim/nightSky.js `cometDir`); its tails point away from the sun (`cometTail`: the sunlight and the
solar wind push the dust and the gas straight back from it, so on the sky the tail runs along the great circle
from the sun through the head, beyond it): a narrow blue ion tail and a broader yellow-white dust tail curving to
one side, shown as the sky darkens.

### Tests

[test/nature.test.js](../../../test/nature.test.js): a tsunami drawing back, baring the seabed, flooding by the
ground's height, not past a ridge, sweeping a man inland, draining, leaving the hollows to the run-off; an
undersea quake's tsunami; a tornado lifting and throwing a man, not a lorry, a crate, not a drum; tearing up a
shed; a comet's tail away from the sun; the Story's actions.

## Limits

- The tsunami is a run-up line over the ground (its front's speed, the water's height falling off inland, joined
  to the sea), not a solved shallow-water wave: it does not reflect, refract or funnel up a bay; its draw-back
  and set-up are of the whole sea at once.
- A tornado's funnel is the wind hose's points (no debris cloud of its own), and its wind in the air model is
  only where the air grid is; it tears a tree apart piece by piece (leaves and needles at 22–25 m/s, twigs 30,
  bark and wood voxels 48–55), not a whole tree ripped out of the ground at one wind speed (FEAT-197).
- A comet stays where it is put (no orbit).
