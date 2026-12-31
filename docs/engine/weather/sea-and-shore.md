# The sea and the shore: waves, storms, tides, the beach and blown sand

The sea's waves by the wind, its fetch, its floor and the moon's tide; storms; the island group; the beach,
sand banks, the swash and dunes; sand and leaves blown by the wind. Waves breaking on what stands in the sea
and on boats are in [waves and spray](waves-and-spray.md); the life in the sea in [sea life](sea-life.md); the
water's optics in [the water engine](water-engine.md#reflection-and-refraction).

History: [PLAN3 BX](../../plans/history/plan3-ba-bz.md#phase-bx--shores-sand-banks-the-swash-and-dunes),
[CX](../../plans/history/plan3-ca-cz.md#phase-cx--water-on-the-land-and-the-sea-by-its-floor-run-off-mudflows-evaporation-floods-waves-tides),
[DL](../../plans/history/plan3-da-dn.md#phase-dl--the-dunes-sand-and-shore-as-one-the-rain-yards-pond-and-puddle).

## The sea, storms and the island group

### The sea

render/ocean.js. A sum of Gerstner waves travelling with the wind: the wind speed sets their height (a fully
developed sea, significant wave height ≈ 0.025·U², capped at 2.2 m) and length (longer waves run faster,
ω = √(g·k)); a low swell remains in a calm, and whitecaps break on the steepest crests above ~6 m/s. Rain
roughens it with rings. Its colour comes from the depth down to the real bottom under it (the voxels, kept up
to date): clear turquoise over sand where it is shallow (you see the bottom), dark blue where it is deep,
grey-green under a grey sky; the sky and the scene are mirrored in it by the Fresnel law. On the shore the
waves shoal, turn to face it and break, spilling or plunging (below), with foam along the waterline; against a
hull they are damped in its lee and slap against it in foam.

### Storms

Weather › Storm, or `&storm=1`: a gale (the wind goes up to 35 m/s) with driving rain under a low dark sky and
lightning flashing over the sea. The sea builds with the wind: above ~10 m/s the waves keep growing (up to
4.5 m here) and lengthen, whitecaps break on most crests and the wind tears the foam off them into streaks
(spindrift). The same wind drives any fire, and bends the grass flat.

### The island group

world/gen/terrain/archipelago.js, render/archipelago.js. The ship and the island lie in a group of islands, drawn round
whichever zone you are in: a large high island, a long one, volcanic cones, islets, a sand cay and a sunken
reef ring, each with its fringing reef and lagoon, on a deep ocean floor with ridges and troughs. The sea floor
runs on from the island's own voxels (a shelf sloping away from it), and the sea takes its depth from it: light
and clear over the reefs and lagoons, deep blue beyond, surf on the other shores.

### Photographed surfaces and grass

Grass, beach sand, the hilltops' rock, basalt and burnt ground are photographs (CC0 scans from
[Poly Haven](https://polyhaven.com): `aerial_grass_rock`, `coast_sand_01`, `aerial_rocks_02` and
`burned_ground_01` by Rob Tuytel, `dark_rock` by Amal Kumar; src/render/photo/), colour and normal map, laid on
all three axes in world space over the voxels' own colours (so charring, wetting and glow still show), and on
the volcano and the other islands. **Grass** is real blades, a tuft on every grass voxel, bending in the wind
(its strength and direction, gusts running across). A lighter sets it alight.

### Swimming

The open sea is water to the walk-through too. In deep water you float with your head out, riding the waves;
hold C / Ctrl to dive and Space to come up; under water you swim where you look (W and the mouse) and breathe
from your mask. Falling in and coming up: [the water engine](water-engine.md#going-into-the-water-one-interaction-layer).

## The sea by its floor, the wind and the moon

sim/seaState.js, render/oceanShore.js. Try it: `?scenario=terrainWater` (Weather › time 12:15 and 18:30: high
and low water, a 3.2 m spring range), `?scenario=dunes`.

- **The wind's fetch.** Over a fetch F (weather.fetch, km; a terrain's sea: its `fetch`) the sea grows only so
  far (JONSWAP): g·Hs/U² = 0.0016·(g·F/U²)^½, g·Tp/U = 0.286·(g·F/U²)^⅓, at most the fully developed sea.
  10 m/s over 10 km: Hs ≈ 0.5 m, Tp ≈ 2.9 s (the open ocean: 2.2 m, 7 s). No fetch given: the open sea.
- **Shoaling.** A wave keeps its energy flux as the water shallows: its height goes as Ks = √(c_g0/c_g)
  (ω² = g·k·tanh(k·h)): a little lower at middle depths (~0.91), then higher, shorter, slower and steeper
  towards the shore. It breaks at H ≈ γ·h: 0.78 for the drawn sea and the boats (`shoalFactor`: one rule for
  both), the beach's own index for the surf (Weggel: higher on a steeper beach and for a longer swell); in the
  surf zone it stays at γ·h. The spray's impacts on what stands in the sea take the same rule
  (sim/waveSpray.js `shoal`). The open sea's waves have no floor on the sand at the waterline.
- **Breaking: spilling or plunging** by the Iribarren number ξ = tan β / √(H0/L0) of the beach (Battjes): under
  0.5 spilling (white water tumbling down the front of a long crest; the surf zone white behind it), up to 3.3
  plunging (the crest sharper, leaning forward, a line of white where it lands), surging past that (it runs up
  a steep face unbroken).
- **Refraction.** The part of a crest in shallower water goes slower, so the crests turn to lie along the depth
  contours (Snell: sin θ / c the same along a ray; the rays spreading Kr = √(cos θ0/cos θ)). The sea's floor
  field (`seaFloor`: per column the depth under the level now, its slope, and the time a wave of the sea's
  period takes from there to the shore: the eikonal over the depths, each crossed at its own speed) gives, in
  water shallower than ~0.4 of the waves' deep-water length, the shore's own wave: its crests the lines of
  equal travel time, running in along its slope, higher by shoaling and Kr, steeper as they go, broken at the
  beach's index. It takes over from the open sea's waves there (`shoreWave`; the shader's `oShore`, a
  half-float texture of the field). Made again when the tide has moved half a voxel or the ground changed (at
  most every 4 s).
- **The tide** (`tideAt`, `stepSeaState`): the equilibrium tide of the moon and the sun where sim/sky.js has
  them: the semi-diurnal part of the tide-generating potential, (3/4)·K·cos²φ·cos²δ·cos 2H
  (K = (M/M_E)·(R_E/d)³·R_E: 0.36 m for the moon at its mean distance, 0.16 m for the sun), with a tenth of the
  diurnal part (sin 2φ·sin 2δ·cos H), scaled to the scene's spring range (`tideRange`, m; a coast's lag
  `tideLag`, h). Two highs and two lows a lunar day, each day's ~50 minutes later; springs at new and full moon
  (the scene's range: 3–4.5 m for 4), neaps at the quarters (~a third of it); a near moon (perigee) more. It
  needs the sky's clock to move: with `clock: 'running'` the sea rises and falls over the hours; set the time
  and it is that hour's tide. The sea's level moves (sea.level0 the mean), and with it the drawn ocean, the
  shoreline, the swash and the wet sand (the depth map, every 3 s), what floats on the sea (the boats' water
  level, the frigates'), the waterline the spray breaks on, the rain water's sea columns. A tsunami's draw-back
  adds `w.seaSurge` ([nature's forces](nature-forces.md#a-tsunami)).
- **In the simulation and the view alike**: the boats feel the shoaling and breaking (their waves by the depth
  under them) and, in the shallows, the shore's turned wave as a plane wave over the hull (sim/buoyancy.js
  stepFloats); with a view the very waves drawn (render/ocean.js heightAt).
- **Costs**: the sea floor field ~60 ms on that grid, again only when the tide has moved half a voxel (every
  ~10–20 minutes of a 3 m tide) or the ground changed (at most every 4 s); the tide ~3 ms once a second while
  the clock moves (the sun and the moon by Meeus), nothing without a range; the shader: three more texture
  reads a vertex near the shore, the shore's wave a sine.

## Sheltered water

sim/seaShelter.js (FEAT-46), numbers in `src/files/rules/seaShelter.json`. Try it: `?scene=tavernInside` and walk out
of the tavern onto the quay: the harbour's water is a chop, not the open sea's swell.

The weather's waves are the open sea's. Where the water is not open to them (a harbour, the lee of a breakwater
or a quay, a basin closed to the wind) they are lower and shorter:

- **The water**: the sea at the still level (`seaLayer`: the empty cells of that layer joined to one open to the
  sky, as the spray's waterline has it; under a pier or a quay's deck is joined to the open water, a void under
  the land is not sea) on a coarse grid (`cell`, 2 m; larger in a big world, at most `maxCells` a side): water
  where most of a cell's columns are sea (a pier's piles let it through).
- **The fetch**: from each water cell rays go upwind over the water at `rays` (-60° to 60°) round the waves'
  way, weighted by cos^`spread` (their directional spread). A ray that reaches land after F m has the
  fetch-limited sea of F (`fetchLimited` above: Hs as √F, Tp as ∛F); one that leaves the world over water, or
  runs `maxFetch` m, the open sea's (the sea goes on past the world's edge). The cell's height factor is the
  root of the rays' weighted (Hs/Hs open)²; its period factor the rays' energy-weighted Tp ratio.
- **Diffraction**: round a breakwater's head and in through a basin's mouth the waves spread into the lee,
  falling off by e per `diffract` × the peak wavelength (at least `diffractMin` m) of water between (a
  chamfer sweep over the grid, through water only). No point below `floor` (a basin keeps its ripple).
- **Who reads it**: the spectrum (sim/waveSpray.js `seaWaves`) carries the grid (`spec.shelterGrid`, worked
  out when first asked for, again when the voxels change, at most every `rebuild` s, when the tide moves the
  level a voxel layer, or when the wind turns `turn`° or changes `windStep` m/s). `waveField` scales the
  waves' height and period there, so the impacts on what stands in the sea, the overtopping surge over a quay
  (`surgeAt`, "A wave breaks over you!" in the walk) and the spray are a harbour's; a harbour's whitecaps are
  fewer by the same factor. `waveHeight` (sim/buoyancy.js) reads it, so what rides the spectrum (the frigate,
  the submarine, the kraken's swell over the sea, the wreck's boats and drowned) does; the floats' own waves
  (no view, `stepFloats`) and a boat's slamming and spray (sim/hullSpray.js) by the shelter where it lies.
- **Numbers**: an open coast 1; 10 m behind a 160 m breakwater in a 12 m/s breeze ~0.08, by its head ~0.7; in a
  basin walled on three sides, its mouth away from the wind, 0.1–0.2. The harbour village (Fantasy, its zone
  open to the south, the wind from the west): ~0.35 at the walk start's quay, no surge over the quay in the
  default 6 m/s (a gale from the west: a few centimetres, a sixth as often as before); a 20 m/s gale from the
  south, onto the quay across open water, still puts up to 0.8 m over it, as over the rocky coast's causeway.
  test/seaShelter.test.js.
- **Costs**: the village's grid (16 × 15 cells, 7 rays) ~3 ms; a 128 × 128 grid with long rays some tens of ms,
  only when the voxels change (at most every 4 s) or the wind turns; a lookup a bilinear read.

## The beach

tools/authoring/lands/beach.js. From the sea up, a wet strand at the waterline (dark, washed by the sea), the dry sand above
it rising gently to a berm, a line of driftwood where the high tides left it, and behind it low dunes (their
crest wandering along the shore) tufted with marram grass, easing into the land. The camp island's south shore,
outside the base's south wall, is one (tools/authoring/lands/campIsland.js `beach`, `beachFrom`/`beachTo`: the sector of the
shore); the Beach object (Edit world › Nature) puts one anywhere, the sea along its +Z edge.

### Sand banks, the swash and dunes

tools/authoring/lands/beach.js, world/gen/terrain/dunes.js, render/shore.js, render/waterSurface.js, render/waterOptics.js,
render/oceanShore.js. Try it: `?scenario=dunes`.

- **Under the water**: a sand bank some metres out with a channel through it, a low ridge and its runnel close
  in (tools/authoring/lands/beach.js `seaFloor`, the beach's `bars`); the swell shoals and breaks over them. Ripple marks on
  the sand under the shallows and on the wet strand, their crests along the waves.
- **The swash** (render/oceanShore.js `SWASH_GLSL`, sim/seaState.js `swashAt` and the rest: the same rules):
  the breaking wave, its run-up and its backwash are one water surface.
  - One swash a wave: the wave count u = (time to the shore + t) / Tp + a wander along the shore
    (`swashJit`); the crest that reaches the waterline at u = n + 0.75 starts swash n.
  - Its front (a ballistic swash slowed by friction and the water soaking in): up fast to its reach in 0.35 of
    the period, back slower and a quarter of its reach under the still level (the run-down) as the next
    arrives. Its reach by the waves (`swashReach`), by the wave (the groups, 0.7..1.3, the sea's own wave as
    high: `swashGroupAt`) and in lobes along the shore that change from wave to wave, its edge ragged; the
    run-down cut at its ragged front everywhere in the swash band.
  - The sea's surface itself runs up the sand (render/ocean.js: the ground's height over the still sea in the
    depth map's fourth channel, the terraces smoothed as the mesh ramps them and across the waterline, land
    and water together: `groundElevation`): a sheet thin at its front and deeper behind (at most 3–14 cm by
    the waves), lying as the sand does, nothing past its front; the bore's foam carried up and back on it, a
    lacy band at its front, thick going up and thinning as it drains.
  - The sand it leaves glossy and darker with the film soaking in, matt again in ~2.5 s (`swLeft`: the time
    since its front went back down past it); dark to a ragged line about its highest reach (1.3 × the mean),
    dry and pale above (`addUnderwater` `wet`); the sand the backwash draws the water off is not tinted as
    under water.
  - Past the sides the beach is carried on (render/edgeGround.js `shoreSkirt` `sides`, render/ocean.js
    `uSkirt`): the sea's floor, the shore's wave and the swash go on as at the edge. The strand's one-voxel
    terraces are laid onto one ramp (mesher.js `GROUND_RAMP`, its reach by the tier: `groundRamp`); the
    beach's colours fade over a few metres.
- **The coast's foam line and the swash far off**: [below](#the-coasts-foam-line-and-the-swash-far-off).
- **The tide line**: shells, clumps of wrack and weathered driftwood logs (tools/authoring/lands/beach.js `beachShore`,
  render/shore.js, by the quality's `shore`; drawn only: they do not burn).
- **Dunes** (world/gen/terrain/dunes.js; the beach's `rows`, `blowout`, `paths`): rows shaped by the wind, a long slope to
  the sea, a crest, a steep slip face to the land; marram in tufts on the crests and sides bending in the
  gusts; a blow-out scoured through the first dune with its lobe of sand behind; a path winding through. The dry
  sand blows (below). The sand is hex-tiled on every tier but the lowest (quality.js `hexGround`); past the
  world's edge the beach's cross-section carries on (render/edgeGround.js `shoreSkirt`). The skirt's sea floor
  stays under the sea (no roll lifts it out) and falls away past the corner on the sea's end, as the ocean's
  floor does; the strand within the tide's reach is drawn as sand, the land inland as its own ground.

### The coast's foam line and the swash far off

render/coastFoam.js, render/ocean.js, render/oceanShore.js `ShoreField`, render/tslSea.js (WP-COAST, AAA-13 (4) and
(5)); numbers in `src/files/rules/seaCoast.json`. Try it: `?scenario=seaSpray` (the look bench's `coast` and `shore`
shots).

- **The foam line** where the sea meets the land was the depth map's per column depth under 5–15 cm, read bilinearly:
  round every column whose top is at the still level (the causeway's rubble, the stones on its bed, a beach's strand)
  a square of white, and the surf's lines (iso-depths) in square rings round it. Now it is a band of a distance: each
  column carries its signed distance (m, out to sea > 0) to the waterline, the still level's contour over the
  ground's smoothed height (`groundElevation`, clamped to ±0.6 m and blurred half a metre more so a steep slope's
  voxel steps go too), its segments worked out cell by cell between the columns' centres (marching squares), exact
  within 2.5 m of it (`coastDistance`). Read back bilinearly it is continuous across the columns and its zero
  follows the coast: along a diagonal coast within 0.13 of a voxel of straight (the old line wandered a quarter to
  half a voxel in the columns' steps). It travels in the shore texture's fourth channel (a half float a column: the
  sea has no texture unit to spare, test/textureUnits.test.js), made with the depth map every 3 s.
  - The band: 0.3 m + 0.35 × Hs wide, its edge broken by two octaves of noise, out with the swash's run where one
    runs and breathing with a slow beat elsewhere; the same lacy foam as the rest of the sea's.
  - Over the land (a crest washing over the causeway's top) the sea's white thins out where the sheet is under
    12 cm over the ground's smoothed top, not cut off white at each voxel's edge it meets (`washK`).
  - The surf's lines and the water's colour in the shallows take the smoothed ground's depth (`foamDepth`): a column
    flush with the still level is no hole to 0 in it.
  - WebGPU: the sea's port draws the same line, the shore's wave, the swash and their foam, the same numbers and
    uniforms (render/tslShore.js, WP-WGPU3B: [the sea's shore on WebGPU](../rendering/renderer-core.md#the-seas-shore-on-webgpu));
    the wet sand the swash leaves on the voxel ground is still the WebGL patch's.
- **The swash far off.** The sea's mesh is a polar grid round the camera (`geoFor`), its vertices `oceanStep(r)` m
  apart (0.7 m in its fine middle at medium on seaSpray, a metre or more tens of metres off; finer on the higher
  tiers by their `oceanSeg`). A vertex past the swash's front sank under the sand, so the sheet's edge was the
  triangles' straight edges wherever they are coarse. From 0.25 to 0.6 m of spacing (`swashLod`) the vertices just
  past the front (within 0.35 × the spacing of height, at least 5 cm) are lifted 2 cm a metre of spacing over the
  sand instead (`swashVertexY`, the shader's `oSwashFar`), and the edge is the front each pixel works out (it
  discards the water past it): on a 0.2 slope with vertices 0.8–3 m apart the edge came 0.1–0.4 × the spacing short
  of the front, now within a centimetre (test/coastFoam.test.js). The vertices further up stay under the sand, so
  only a ring of triangles more is drawn.
  - Far off, as a pixel covers 4–25 cm of the ground: the front's finest ragged noise (`swFar` in SWASH_GLSL) and
    the foam's finest lace fade to their mean, and the front's band of foam is kept at least two pixels deep (its
    brightness kept), so it does not break into dashes.
- **Costs**: the distance field 3–5 ms on seaSpray's and dunes' grids (200 × 160, 192 × 264), with the depth map
  every 3 s; the shader one texture read and two noises a fragment for the line, the swash's far form a few
  arithmetic operations a vertex.

## Wind-blown sand

sim/sand.js, once a second, on every column whose top is sand (a beach, an island's shore, a terrain's sandy
area). Try it: `?scenario=campIsland&walk=1&dryGale=1&at=52,4.1,79.5,180` (Weather › Presets › Dry gale).

- *Wet or dry.* The strand (its top within 0.3 m of the sea, or beside standing water) is always wet; rain
  soaks the rest where it reaches (sim/rainPuddles.js) and it dries again over half an hour to an hour, faster
  in sun and wind. Wet sand does not move.
- *The wind at the surface.* The weather's (2 m) or, where the air is stirred (a helicopter's downwash), the
  air's (sim/airAt.js); in the lee of what stands upwind (a wall, a crate, a log, a dune's crest, marram) slowed
  over a wake ~10 heights long. Its friction speed by the log profile, u* = κ u / ln(z / z0), z0 ≈ 0.1 mm.
- *The threshold* (Bagnold): u*t = A √((ρs − ρ) g d / ρ) ≈ 0.23 m/s for dry sand of 0.25 mm, ≈ 5.7 m/s at 2 m.
  Under it nothing moves; damp sand needs more.
- *The flux* (Lettau and Lettau): q = C (ρ / g) u*² (u* − u*t), C = 6.7: ~0.015 kg/m/s at 9 m/s, ~0.05 at 12,
  rising faster than the cube of the wind. It is carried downwind column to column, a share fanning out to the
  sides; it piles up against what stands higher than a dune's step, and behind a thing the flanking streams curl
  into its wake and drop there (a shadow dune). Drifts steeper than the angle of repose slide; a drift a voxel
  deep becomes a voxel of sand, a column scoured a voxel down loses its top (hours of a gale).
- *Onto what is not sand*: sand blown onto a road, a path, a pad beside the beach lies there as a skin
  (`F.skin`) and is carried on from there, so it crosses a road rather than stopping at the sand's last column;
  drawn there too.

**Drawn** (render/sand.js) only near the camera: low streamers of grains skimming and hopping downwind a hand's
breadth over the dry sand, as many as the flux (none where it does not move). In a strong wind (`SandHaze`) a
haze of blowing sand: its density by the flux (`sandHazeOf`) carried on downwind over the columns in the
wind's order, thinning over a few metres (further in a storm), going on at its height off a crest (streamers
over the slip face, coming down further on: `hazeField`, 5 times a second), drawn as layers over the ground
(render/quality.js `sandHaze`: 10/8/5/3/0) up to a hand high in a fresh wind and ~1.8 m in a storm (22 m/s),
its density falling off with the height, streaked along the wind and running with it; the wisps fade into it.
Where the post-processing is on, the media pass marches it as a volume (render/media.js `hazeAt`), its extinction
× the ray's slant, |sin| of the look's angle (FEAT-344): its density was tuned on the layers, which a ray crosses
once each whatever its slant, so the sheet is as dense as they drew it; without it a beach seen from a few metres up
took ×10..15 that depth and the haze was a flat opaque slab over the sand and the land behind it.
0–3 ms a frame in a gale on the laptop (medium). Ripples on the dry sand, ~10 cm apart, their crests across the
wind that made them (the rain smooths them); fresh drifts paler, rain-soaked sand darker.

## Leaves blown

sim/foliage.js. The dry litter lying is whirled up by the wind a foot over the ground (~0.75 of the 2 m wind, in
the lee of what stands: sim/windShelter.js; stalled right in front of a wall, the eddy at its foot) and blown on
in hops; a leaf blown at a wall, a kerb, a car stops there and drops at its foot (its way checked in steps
under half a voxel). So they travel across the place and pile up in corners, against walls and kerbs, in
hollows and in the lee; where they come to rest on others they lie higher (`L.pile`, per column). The counts
stay bounded (`MAX_FLYING`, `MAX_GROUND`).

## Costs

The camp island (~4 000 sand columns, all its shores) adds ~2 ms once a second of simulated time (the lee is
worked out again only when the wind turns or the ground changes; the columns looked at again at most every
10 s, and only those that changed): ~0.1 ms a step on average against the scene's ~100 ms (node, 0.05 s steps,
a 12 m/s gale).

## Limits

- The tide's range is the scene's (no amphidromes, no resonance; the diurnal part a fixed tenth).
- Sheltered water (FEAT-46) is the simulation's: the drawn sea (render/ocean.js, its shader and `heightAt`, what
  a swimmer and the boats ride with a view) is still the open sea's everywhere (a shelter texture in the
  shader: after the WebGPU work); the shelter is one factor for all the spectrum's components (no refraction of
  the diffracted waves' way, no reflection off the quay walls, no transmission over or through a low
  breakwater); past the world's edge the sea is taken for open.
- The shore's wave is one wave of the sea's peak period (no groups, no set waves), its phase from the
  travel-time field 8 m beyond the voxels fading into the open sea's; no rip currents, no longshore drift, no
  wave set-up; the boats feel the shore's wave as a plane wave over the hull.
- The swash far off (WP-COAST): its edge the pixels' now, but its sheet's height between the vertices is still the
  mesh's (a coarse ring far off); no finer mesh along the shore line. The coast's foam line is one band of the
  distance: no foam left behind by the swash on rocks, no streaks drawn off a point by the current.
- The ships' white water (render/ocean.js `setShipFoam`) is the frigates' only (world.frigates: not the boats,
  the submarine, the carrier); their wet band is fixed to the hull, its foam line at the drawn surface's height
  (render/ocean.js `oceanRise`), still the open sea's waves: no shoaling, no hull's lee.
