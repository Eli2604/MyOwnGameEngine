# Waves breaking and their spray: on what stands in the sea, and on what floats

Waves slamming into a sea stack, a breakwater, a quay or a ship's side, running up it and bursting into spray
that billows on the wind; boats meeting the waves with their own waterline, green water aboard, bow spray and
slamming; a man in the surf. The sea's waves themselves are in [the sea and the shore](sea-and-shore.md); wakes
and splashes of bodies moving through water in [the water engine](water-engine.md#moving-through-water); the air
blowing hard over the water (a rotor's or a dragon's wash, a gust: ripples, cat's paws, spray) in
[wing beats and the air over water](../physics/impacts-and-quakes.md#wing-beats-stir-the-air-feat-364).

Files: `src/sim/waveSpray.js`, `src/sim/hullSpray.js`, `src/render/waveSpray.js`, `src/sim/buoyancy.js`,
`src/sim/boats.js`, `src/sim/wading.js`. Showcase: `?scenario=seaSpray`.

## Waves breaking on what stands in the sea

Whatever stands in the sea (a sea stack, a statue's plinth, a breakwater, a quay, a pier's piles, a ship's
side) takes the waves: they slam into it, run up it as a sheet and burst into spray.

- *The waterline* (`findWaterline`): the solid cells at the still level with open sea beside them. The sea there
  is the empty cells of that layer joined to one open to the sky (so a basement dug below the sea level is not
  sea, and the water under a pier is). Grouped into segments ~1.5 m wide, each with its face's outward normal,
  its slope (how far the face stands back as it rises 1.5 m), the depth at its toe and its freeboard. Faces
  gentler than ~27° are beaches: their swash is the ocean's surf, not spray. Found once per place, again only
  when the voxels change (at most every 4 s).
- *The incoming wave* (`waveField`): the same eight Gerstner components the ocean draws and the boats ride
  (sim/buoyancy.js `waveSpectrum`), in the drawn waves' clock, so a burst comes when a crest you see reaches the
  face. They shoal as the ocean's do; their kinematics are those of water h deep: ω² = g k tanh(kh), the phase
  speed c = √(g/k · tanh(kh)), the surface's orbital velocity a ω / tanh(kh) (no faster than the crest,
  √(g h), in the shallows).
- *The impact* (`waveImpact`), when a crest is at a face: the water runs into it at its orbital velocity into
  the face, plus, for a wave that breaks (depth-limited, H ≈ 0.5–0.78 h; too steep, H/L ≈ 0.07–0.13; or a
  gale's crests breaking anyway, whitecaps), up to 0.7 of the crest's speed c. The momentum flux on the face
  ρ u² A (A the segment's width × H; up to ×3 for a breaker's slam): ~3 kPa from a 2.5 m swell in 6 m of
  water, ~220 kPa from a 5.5 m breaker. The run-up: Hunt's on a slope, R = H · min(ξ, 2.2),
  ξ = tan α / √(H / L₀) (the Iribarren number); on a steep face the flow is turned up it as a jet, (κ u)² / 2g
  with κ = 1.5–2.7 (the flip-through), up to 3 H more. A breaker on a sheer face throws water five wave heights
  up; the causeway's 1:1 rubble lets it run up and back. The sheet leaves the waterline at √(2 g R) and past
  ~3.5 m/s it tears into spray (a share by how hard it broke and how steep the face). Run-up over the face's top
  overtops: green water and a surge across what is behind.
- *The spray* (`SprayCloud`): parcels of drops of one radius each, thrown off the face with the sheet's speed: a
  jet going up the face at its full speed and bursting into drops and mist at its top; drops (0.2–3 mm) torn off
  along the sheet's height, up and out from the face; mist (10–150 µm). Gravity and drag (Schiller–Naumann C_d
  by the Reynolds number, integrated exactly over a step: the mist's response time is milliseconds); the wind
  (the air simulation's where it reaches, else the weather's over the sea by the log profile); eddies (curl
  noise: divergence-free, the mist follows them, the big drops do not); evaporation (d(r²)/dt = −2 D Δρᵥ / ρw,
  ventilated, down to the salt left in it). A 1 mm drop settles at ~7 m/s and is back on the sea in a second or
  two, splashing white; 40 µm mist settles at ~0.2 m/s, rides the wind hundreds of metres and dries to haze in
  ~15 s. Drops that hit a face wash down it as foam. Each parcel spreads (turbulent diffusion, σ² grows by
  2K dt).
- *Drawn like flames, but water* (render/waveSpray.js): soft billboards whose density is domain-warped noise
  churning over their life, so the cloud billows, rises, spreads and fades. Their opacity is the optical
  thickness τ = N r² / σ² (N drops of radius r spread over σ): opaque white where it is thick, a grey-blue veil
  as it thins, a haze as it dries. Lit by the sun with forward scattering (Henyey–Greenstein, g = 0.75): a
  bright rim on the spray against the sun. With the sun low behind you the mist shows a rainbow (40.6–42.3° from
  the antisolar point, red outside). White water spreads round each face's base and where the drops fall back
  (render/ocean.js `setSprayFoam`). Near the camera only (a pool of 6 000 parcels, all of an impact's within
  60 m, fewer to 160 m); further off a few big billows; past 900 m nothing.
- *People*: in the shallows the waves' orbital velocity is in the current at a wader's feet (sim/wading.js
  `waterAtFeet`), and on low ground behind a face (the causeway) the overtopping surge is (its depth
  ~0.3 (R − Rc), its speed ~√(g (R − Rc)), falling off inland): past his footing's hold it knocks him down and
  carries him (`wadeForces`). Waist deep in 1.5 m of water a wave knocks a man over from H ≈ 0.95 m (a 7 s
  swell). Standing in the spray you get drops on your eyes (blurred beads on the screen, running down).
- *Sound* (audio/physics.js `waveImpactSound`, audio/sound.js `wave`): the boom of the slam (by its energy,
  lower the bigger, ~1 % of it as sound, late by the speed of sound far off), the hiss of the spray falling back
  (as long as it is up), the wash running off the face.

**Costs** (node, test/waveSpray.test.js): finding the waterline of a 60 × 50 m coast at 0.5 m cells ~8–16 ms
(once); the impacts ~0.15–0.2 ms a step (72 segments); the spray ~6–10 ms for a frame of 6 000 parcels with the
wind, the eddies and the faces (fewer in practice: ~1 500–3 000 in a gale, ~2–7 ms a frame in the browser).

**Try it**: `?scenario=seaSpray` (a sea stack, a breakwater and a low causeway in a 20 m/s onshore gale;
`&walk=1` to walk out on the causeway). Weather › Wind: calm it and the spray dies away (a calm sea throws
none).

## On what floats: boats, a man in the surf, the debris

The boats are rigid bodies, not voxels on the waterline (sim/buoyancy.js, sim/boats.js; their hidden voxels are
left out of `findWaterline`), so each has its own waterline and meets the waves itself (sim/hullSpray.js, drawn
by the same render/waveSpray.js).

- *Its waterline* (`hullLine`): the hull's outline at its design waterline in its own frame (its half-breadth
  there, sim/buoyancy.js), cut into segments ~0.6 m long down each side (at most 16 a side) and a transom where
  one is in the water. Each: its outward normal, its length, its freeboard (the sheer over the waterline), its
  flare (the side's slope there), the bow's.
- *A crest against it*: every step, each segment in the body's pose now (heave, roll, pitch, yaw), and the
  water's height there on the same surface the body floats on: how far it stands up the side, d. A boat that
  rides the waves keeps d nearly still; at each top of d the rise since the trough is the wave it meets. The
  water runs into it at the waves' orbital velocity less the side's own (its displacement over the step: the
  body's velocity and its turning, heaving, rolling), and rises up it at d's rate. Besides, a gale breaks a
  share of its crests (whitecaps: none under ~6 m/s, 80 % past 18: `pBreak`; on the open sea they cover ~10 %
  of it): a breaking crest reaching the windward side brings its own height and its speed c however the boat
  rides.
- *The impact* (`hullImpact`): the face's (`waveImpact`: the slam ρu²A, breaking, the energy), and up the side
  the faster of the blow across it turned up as a sheet, (κ u)²/2g with κ = 1.2–2.4 (a hull gives: less than on
  a quay), and the water rising up a flared or round side thrown off it as a jet (Wagner: a wedge entering at V
  with deadrise β throws its spray root at π/2 · V · cot β); torn into spray past ~3.5 m/s.
- *Green water*: over the gunwale (its freeboard in this pose: the low side of a heeled boat less) the sheet
  (~0.3 (R − F) deep at ~√(g (R − F)) for 2 √(2 (R − F)/g), on average half its peak flow) comes aboard
  (sim/buoyancy.js's water aboard: its weight, its free surface sloshing, run out again over a low gunwale), and
  the people near it are wet (`who.wet` 0..1), pushed (`who.greenWater`: its speed, its force; their weight
  slides with it up to ~25 cm).
- *The blow on the boat*: the crest's water over the segment stopped at its speed across the side (half
  reflected, a breaker more) is an impulse on its sway and surge, about its centre of mass (roll from the
  waterline under G, yaw), a breaker's lift on a flare. Only the dynamic blow: the wave's heave and roll are
  buoyancy's own. Bounded: a step's blows change the hull at most by ~8 % of the water's speed at it
  (±0.15 rad/s in roll, pitch, yaw).
- *Its own motion*: under way the bow wave climbs the stem and peels off as a sheet (past Fn = V/√(gL) ~0.3; a
  planing hull's whisker spray), ~0.1 ρ V T² kg/s a side, thrown out and up (~35–45°) at V·(0.75–1.1), its root
  moving aft as it gets up to planing, more when the bow also rises and falls in a sea. *Slamming*: the forefoot
  (0.15 L aft of the stem) out of the water and back in faster than Ochi's threshold 0.093 √(gL) (at least
  1.2 m/s): a burst ~2 B (v − 0.7 v_th)² kg and the bow lifted (the added mass stopped at v, at most 30 % of its
  closing speed: buoyancy does the rest). *Wake*: white water astern every 0.35 s under way (the ocean's foam),
  the prop's wash. *Oars* and the canoe's *paddle*: a splash where each blade goes in and comes out (the oars'
  catch and release, sim/boats.js) and a ring on the water (sim/wading.js `ring`).
- *A man in the surf* (sim/wading.js `wade`): at each crest that reaches him a splash off his body
  (`bodySplash`: the face's impact on a 0.45 m wide body; nothing in a calm). *The debris afloat*
  (physics/simPhysics.js chunks: a crate, a barrel, a plank), near the eye: the same.
- *The weather*: the waves are the weather's (`seaWaves`, worked out again whenever the wind or the chop changes:
  set the wind in the Weather panel and the sea, the static faces' spray and the boats' all follow it), the
  spray goes downwind with the air, the whitecaps by the wind. In a harbour, behind a breakwater, in a basin
  closed to the wind they are lower and shorter, and so their impacts, the surge and the spray:
  [sheltered water](sea-and-shore.md#sheltered-water) (FEAT-46).

### What it does, measured

- Calm and at rest a boat throws nothing (a 6 m launch: no side impacts, 0 kg).
- Lying to in a rising wind (beam on, on the quarter and bow on, 30 s each): 3 m/s (Hs 0.4 m) no side impacts
  and 2 kg (a slap or two off the bow), 7 m/s (Hs 1.4 m) 5 and 50 kg, 10 m/s (Hs 2.3 m) 10 and 330 kg, 14 m/s
  (Hs 2.9 m) 20 and ~2 t; the blows on it ~4, 4, 42, 160 kN·s.
- Under way in a calm the bow throws ~0.9 kg/s at 2.9 m/s, ~3.9 at 3.9 m/s, ~22 at 6.2 m/s (a 30 kW launch);
  into a head sea it slams more often than lying to in the same sea.
- A deep-laden open boat with 0.5 m of side in 8 m/s takes green water and its people get wet; a 1 m side does
  not. A 6 m open launch lying beam on in 14 m/s takes ~1 m³ in two minutes and stays upright; in a breaking
  20 m/s gale (~80 % of the crests break on it at full height, each dumping 0.5–2 m³ aboard) beam on the
  breakers fill it and roll it over, in ~10–65 s; head to the sea it rides it out nearly dry
  (test/boatStability.test.js; its stability: [physics and sound](../physics-and-sound.md)).

### Level of detail and costs

Node, test/hullSpray.test.js. A boat farther than 220 m from the eye is worked out every other step on half its
segments, its impacts marked coarse (white water only, no parcels), its own spray not made; past 900 m nothing.
The boats' parcels come out of the spray's one pool of 6 000, at most 45 % of it. Eight 6 m boats in a 16 m/s
storm: ~55–80 segments a step, ~0.2–1 ms a step, their spray ~0.4–4.7 ms a frame (~300–600 parcels; the slower
figures on a loaded machine). In the browser (the seaSpray scene, two boats in the gale) the boats' step
~0.1–1.5 ms, the whole spray 2–10 ms a frame with 1 000–2 300 parcels.

**Try it**: `?scenario=seaSpray`: a launch moored off the stack, two aboard, and a motor launch running up and
down past it; `&wind=1` for a calm (the launch's bow still throws its sheet under way), `&wind=12` a fresh gale.
In the full 20 m/s gale the moored launch lies head to the sea on its line and rides it out; the motor launch,
beam on to the breakers on its turns, can be filled and rolled over.
