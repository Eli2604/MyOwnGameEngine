# Water on the land: the waterfall, the river, run-off, floods and the cenote

The water that is not the sea: the island's waterfall and river and the mill on it, the rain soaking in and
running off, mudflows, evaporation and floods, and the cenote. How water pushes things (sluices, wheels,
containers) is in [water with weight and force](water-force.md); the shared model and surface of every water
in [the water engine](water-engine.md).

History: [PLAN3 CX](../../plans/history/plan3-ca-cz.md#phase-cx--water-on-the-land-and-the-sea-by-its-floor-run-off-mudflows-evaporation-floods-waves-tides),
[DL](../../plans/history/plan3-da-dn.md#phase-dl--the-dunes-sand-and-shore-as-one-the-rain-yards-pond-and-puddle),
[EZ](../../plans/history/plan3-eo-ez.md#phase-ez--the-cenote-a-sinkhole-on-the-island-the-seas-water-in-it-a-flooded-passage-to-the-sea),
[FO](../../plans/history/plan3-fo-fz.md#phase-fo--the-round-5-look-problems-the-hands-at-the-aimed-pistol-water-on-the-land-the-terrain-showcase).

## The waterfall, the river and the mill

### The waterfall

tools/authoring/lands/islandFall.js, sim/river.js, render/waterworks.js. On the other side of the island from the volcano, in
the west: a stream on a rocky height pours over a 4.4 m cliff into a plunge pool. The sheet of water leaves the
brink at the speed of critical flow there (depth ≈ 0.715·(q²/g)^⅓) and falls free in a parabola, white with air
lower down, with spray and mist rising off its foot (it keeps the rocks and the ledge wet). Behind it a
**walkway** is cut into the cliff: from the level rock beside the pool you step up onto a ledge in an alcove
under the brink and walk behind the falling water (it passes ~0.8 m in front of you at head height) and out
the other side.

### The river

From the pool a river runs down through the land to the sea, in level reaches held by sills of rock it pours
over (small cascades), and out over the beach into the sea.

- Its water is voxels (it soaks, boils off, freezes); the source gives a steady 1 m³/s, and through every
  cross-section of the river v = Q / A (A the open water there, less any ice): slow in the deep pool, faster in
  the narrow race at the mill.
- What floats (a crate, a swimmer) is carried down to the sea ([what is in the stream](#things-in-the-stream)).
- A dam (anything solid filling a section) stops the river below it; frozen to the bottom it is shut too;
  dried out (lava, a crater in the bank) the source fills it again. Running water freezes more slowly than
  still water.

### The water mill

models/mill.js. A rubble-stone mill house with a timbered gable, millstones, a hopper and sacks inside, and an
undershot water wheel on its river side, its outer bearing on a race wall that narrows the river at the wheel.
The wheel turns with the water: the drag of the current on its immersed paddles, ½ρ·Cd·A·(v−u)|v−u| (u its rim
speed), against the friction of its gearing and grinding stones, with the inertia of the wheel and the runner
stone: it spins up over seconds, runs a little slower than the water (~4 rpm), and runs down and stops when the
river is dammed or dry, the ice grips it, or it is out of the water. The mill is an object of its own: put it
on any river bank, or in a whirlpool's current. Overshot wheels and other currents:
[water with weight and force](water-force.md#spouts-sluices-wheels).

## Water paths: the current and what is in it

FEAT-235 W1: world/gen/terrain/waterPaths.js, sim/river.js, sim/stirrers.js. The Terrain editor's water paths
([terrain tools › water paths](../editor/terrain-tools.md#water-paths)) become rivers of sim/river.js when the
terrain builds. They work like the island's river: v = Q / A through each cross-section, the source filling
it again, dammed or frozen shut.

### Held by its structures: reaches

FEAT-235 W3, sim/pathReaches.js. A gate, a weir or a lock put on a path cuts it into reaches, each with one level,
set every river tick (0.25 s) by what comes in over or through its upstream structure and goes out through its
downstream one: a shut gate raises the reach behind it to its banks and lets the one below run down, with still
water at its face; let go, a jet by the head across it until the levels even out; a weir holds its reach at its
crest and spills over it; a lock's keeper fills and empties its chamber between the reaches either side. The
current along a reach is the flow through it, so v = Q / A and `flowAt` carry it. The stations' levels and the
water voxels follow a layer at a time. A river's columns are marked (`w.riverCols`): the run-off's stranded-water
pass (sim/openWater.js) leaves a shallow race's water alone, and the air's view of voxels sliding down a race is
brought up to date with the air (5 times a second), not every step. A reach's level is its volume's; its surface
is not flat while water runs through it (WP-W5, `reachProfile`): it falls along the reach by the slope the flow
needs (Manning), and a gate let go sends a wave down the reach below it at √(g·y) + v, the water let in standing
behind its front until the front reaches the reach's foot; still water lies level. Details and formulas:
[a path's reaches](water-force.md#a-paths-reaches-gates-weirs-and-locks-on-a-water-path).

The assistant (FEAT-235 W4, editor/assistantWater.js) lays a path (`layWaterPath`), puts the structures on it
(`putOnPath`) and works them (`operateWater`): in Play a gate's `release` or `shutNow` and a lock keeper's
`cycle` are set on the running world, and the reaches answer at the next river tick
([terrain tools › from the assistant](../editor/terrain-tools.md#water-paths-from-the-assistant)). A path laid
again (a waypoint moved, the same name from the assistant) has its old channel filled first, so the old bed holds
no water.

### One current for everything

`flowAt(world, x, z)` (sim/stirrers.js) returns `{ v: [vx, vz], surface, depth }`. The current is
`waterStirAt` (the rivers', the whirlpools' and the run-off sheet's), with the water's surface and its depth to
the bed there. Boats drifting (sim/boats.js), swimmers and bodies (sim/waterBody.js), waders (sim/wading.js),
blood in the water and things afloat all read the same current, and so do the water works on a path (W3): an
undershot wheel on a path is turned by the current at its axle.
`riverCurrent` finds its station through a 6 m grid of the river's stations: a query costs ~0.5 µs.

### What stands in the stream

Every second sim/river.js `findObstacles` looks at the channel's columns (its banks left out) at the top water
layer. Anything solid there pierces the surface (a rock, a bridge pier, a wreck, a placed structure). Clumps of
such columns become discs of their area. A clump only counts when there is open water on both sides of it,
because the stream must split round it: a bump of the bank does not count. A clump across most of the width is
a weir or a dam, which the section's area handles. A mill's own voxels are left out (its wheel turns in its
race). Heavy loose things lying still on the bed count too (`onBed`). Round each disc the current is:

- **potential flow past a cylinder**, W' = U(1 − R²/z²), at 0.6 of its change from the free stream: stopped at
  its nose, the water parting round it, up to ~1.6 × as fast beside it. The continuity of the section adds to
  that: the rock takes part of the open area, so v = Q / A is higher there;
- **its wake**: behind it (downstream) a slack eddy over ~6 radii, widening and filling in. Right behind it the
  water turns back on itself (−0.2 × the stream at the middle) and is drawn in from the sides.

With a 1.2 m rock in a 4 m stream running 1 m/s (test/waterPaths.test.js): 1.76 m/s beside it, −0.2 m/s right
behind it, 0.35 m/s 2.5 m behind it, 0.86 m/s 5 m behind it.

A rock **under the surface** (WP-W5) bends the stream by the share of the depth it takes (from a third of it; a
lower bump is the bed's roughness): its parting, its fast sides and its slack lee are a piercing rock's times that
share, and the water over it runs faster (1 / (1 − f/2), at most 1.5 ×). White water over it is that share of a
piercing rock's (the numbers: src/files/rules/waterPaths.json `obstacles`).

White water shows on the surface where the stream meets a rock and for a few radii below it (`r.foam`, the
ribbon's foam in render/waterworks.js).

### Things in the stream

A loose thing in the water (sim/stirrers.js `streamStep`; `hullOf`: a crate is a box 2r × 2r × 2half, a drum
or barrel a standing cylinder, a log or a body a lying one):

- **Float or sink**: it floats if it weighs less than the water it can displace. Its draft is its mass over the
  water's density and its footprint. An empty 25 kg crate (0.9 m) draws 3 cm, a 3 m pine log half its 0.4 m.
  A stone of 1.5 t/m³ sinks.
- **Pushed with the stream**: the water drags it towards its velocity over the part of it that is in the
  water, by ½ρ·Cd·A·|u − v|(u − v) on its wetted breadth plus skin friction on its wetted bottom (and ~0.15 m/s
  of the water's eddies, so it comes up to speed). The water it sees is the surface current, slower towards
  the bed (a 1/7 power profile), averaged over its draft. The air holds back the part out of the water, or
  pushes it in a wind. Its inertia includes the water it takes with it (added mass). An empty crate drifts at
  ~0.8–0.9 of the surface current in still air. A log is slower to get going.
- **Turns with the flow**: the stream's shear across it spins it (half the curl). A long thing (a log) swings
  to lie along its way.
- **Fetches up** against a bank or a rock: anything solid at its waterline and above it, ahead of it. It slides
  along it, or stops at a rock's nose until the parting water carries it off to one side. It can catch in the
  slack water behind a rock. A rock awash is something it rides over. Over a sill or the brink of a fall it is
  swept on at the current, as before. In a whirlpool it goes round with the water, as before.
- **Aground**: in water shallower than its draft (or sunk) it presses on the bed with its weight less its
  buoyancy. The water's drag on it is weighed against friction (μ 0.5): it is dragged along the bed, or it
  stays. A 400 kg crate in a 0.3 m stream grounds and stays, while an empty one floats on. The same 400 kg crate
  floats in 1.2 m of water. Its mass and the depth decide.
- **Let go over open water** (placed or dropped there), it comes down onto the water.
- **Knocks against the others** (WP-W5, `knockLoose`): each thing a disc on the water, a log or a body a capsule
  along its length. Where two overlap they are pushed apart by their masses (the light one moves more) and their
  closing speed along the line between them is taken away, a fifth of it given back (waterPaths.json `loose`). A
  log drifting onto a crate shoves it aside; a raft of crates jostles down the stream without passing through each
  other.
- **A loose log** (WP-W5): *+ Add: Crates, drums or logs (loose)*, What: log. The library's
  nature/trees/dead-log (render/loose.js), 0.56 m across and 2.8 m long, its wood 550 kg/m³ (waterPaths.json
  `log`): it floats a little over half under, turns with the placement, and in a stream drifts and swings to lie
  along it.

The cost (test/waterPaths.test.js): one 36 m river (73 stations), two rocks and ten crates take 0.15–0.35 ms a
step together. A look for rocks takes 0.15 ms once a second.

## Run-off, mudflows, evaporation and floods

Files: `src/sim/runoff.js`, `src/sim/rainPuddles.js`, `src/sim/openWater.js`, `src/render/rainPuddles.js`,
`src/render/puddleWaves.js`. Try it: `?scenario=terrainWater&rain=80` (a valley down to a sandy shore;
Weather › Rain).

### What soaks in and what runs off

The rain on the open ground is the rain water's field (sim/rainPuddles.js: a depth of water per voxel column).
Each ground takes it in by what it is: rock and paving next to nothing (0.1–0.5 mm/h), sand much (25–30 mm/h
after a first 30–40 mm), soil and turf some (4–5 mm/h after a first 8–10 mm), mud and saturated soil hardly.
What it cannot take runs off: in ten minutes of 30 mm/h on a 1:4 slope, rock sheds ~95 %, soil ~60 %, sand
nothing.

### Downhill

sim/runoff.js: a shallow-water flow on the column grid, the local inertial form of the shallow-water equations
(Bates, Horritt and Fewtrell 2010).

- A discharge per metre on every face between two columns, driven by the slope of the water's surface, slowed
  by Manning's roughness (paving 0.015, bare ground 0.03, grass 0.045), no more than critical flow over a
  voxel's step (a weir), no column giving more than it holds: the volume is conserved exactly.
- Sub-stepped by its stability limit (Δt ≤ 0.7·Δx/√(g·d)), four times a second at most, and only over the box
  of columns with water in it.
- The voxel ground's terraces (steps a voxel high) are laid as a ramp under the water (`rampTerraces`), so it
  runs down a slope instead of standing on each step; a wall, a kerb two voxels high stays a step.
- A sheet a millimetre deep creeps at a few cm/s; in the V of a valley it gathers into a stream (on a 1:4 grassy
  valley in 80 mm/h: ~1.2 l/s at its foot against 0.05 l/s across as wide a strip of its side), running at tens
  of cm/s.

### Into the ponds, the rivers and the sea

A column whose top is water takes what runs in and gives nothing back: a pond's or a river's water is voxels,
so the run-off becomes its run-off (sim/water.js: a voxel's worth over its surface is a new layer of water
voxels); the sea (a column under the sea's level, the tide's: sim/seaState.js) takes it. An open field (the
world's ground goes on past its edge) lets it run out over the edge at its normal depth (Manning).

### Mudflows

The flow's shear on the ground, τ = ρ·g·d·S (S the slope of its surface), over the ground's own threshold
(loose soil ~2 Pa, mud 1.2, ash 0.6, sand 0.3–0.6, turf held by its roots ~15, gravel ~8; rock and paving
never) picks up earth at k·(τ − τc) (Partheniades; k = 5·10⁻⁵ m/(s·Pa) for loose soil), up to a share
C = min(0.55, 0.06·(τ − τc)) of the flow; the earth goes with the water and settles (~1 cm/s) where the flow
carries more than it can: the slope eases, the stream spreads, the water stands. More than a fifth of earth is
a mudflow: drawn brown and opaque, and the ground under it muddy (sim/mud.js). Earth taken from a column a
voxel's worth at a time lowers it a voxel; earth laid down is a voxel of mud on top (at most 120 voxels a step).
A cloudburst (100 mm/h) on a bare 1:2 soil slope: ~2 m³ of earth moved in twenty minutes, the flow up to half
earth, a fan of mud at the foot.

### Drawn

render/rainPuddles.js.

- **One continuous sheet** (`puddleSheet`): a vertex at each corner of the wet columns, shared by the columns
  round it, its height their water's mean over the ground's ramp and its depth their mean (a dry column
  counting none, so it thins out at its edges). Round the wet columns a rim of the dry ones next to them is
  drawn too, its outer corners on the ground with no water (`cover` 0, the share of the four columns round a
  corner that are wet): the sheet fades out across it, so a plain whose columns are wet and dry by turns as it
  fills or drains is one sheet with soft edges.
- **Its light** is the shared water look (render/waterOptics.js): where the scene is copied behind the water
  (`wRefrOn`) the ground under it bent by Snell's law and dimmed and tinted over the light's path by its depth,
  its own scattered colour where it is deep, the sky and the scene in it by Fresnel; drawn straight to the
  screen the same as one blend, its body by its depth.
- **Muddy water**: the earth it carries is its turbidity (`wAbsorb`/`wScatter` of its concentration over
  `RUNOFF.mudConc`): brown, its surface still water's; only near the most a flow carries (`RUNOFF.maxConc`) is
  it drawn as wet earth, matt. Its foam in streaks along the flow, a metre long.
- **The rain's rings**: near the eye the rings are waves (render/puddleWaves.js: a wave field of 2.5 cm cells
  over a window round the eye, 12, 8, 4.8 m by the tier: `puddleWaves`, none on low and lowest; the wave
  equation at the ripples' speed, 0.23 m/s, slower under 6 mm; the dry edge a wall they reflect off, damped by
  γ = 2 + 2.5·10⁻⁵ / d² so they die out in the last millimetres); further off the rings fade out as the water
  thins. Not over a pond, a river or the sea, nor on its bank within 3 columns and 15 cm over its level
  (`pondMargin`): the rain there is theirs. The depth drawn eases down over 4 s (`SHOWN_FALL`).
- **Where it runs**: ripples carried along at its speed (two layers half a period apart, so the pattern never
  stretches), rougher and streaked with foam the faster.

### Evaporation

sim/openWater.js `evaporationRate`, Penman 1948 for open water: E = (Δ·Rn/λ + γ·Ea)/(Δ + γ), Rn the sun the
water takes in less what it radiates to the sky, Ea Penman's wind function 0.26·(1 + 0.54·u) mm/day/hPa times
how dry the air is; water warmer than the air at least as Dalton gives from its own temperature. A summer noon
(28 °C, 35 %, 4 m/s, sun): ~0.9 mm/h; a grey autumn day: ~0.03; none while it rains. The puddles dry by it; the
ponds and rivers (each column's top water voxel, every 2 s) lose it from their surfaces (a hot spring's water,
50 °C and more, is sim/geothermal.js's).

### Rain and floods

The rain on a pond or a river is its own (sim/water.js); the run-off of everything round it runs in. A river or
a pond risen over its banks spills: the water left on the land beside it (a voxel deep, or a film) is a sheet
of the rain water's field again (`strandedToSheet`), which runs back down into the river as it falls, soaks in
and dries. A river that runs out of the world runs on past the edge at the level it had at the start (a weir
there: what rises over it runs out). A flash flood of 6 l/s into a channel 0.6 m wide: it rises, spreads over
the flood plain, and when it has passed the plain drains and the river falls back.

### The ledger

`w.waterLedger`: kg of rain, evaporated, soaked in, run out over the edge, into the sea, into the ponds, earth
eroded and laid: the water is conserved apart from the rain and evaporation (test/openWater.test.js).

### Costs

On a 72 × 72 m terrain at 0.25 m (82 944 columns; node): dry, nothing (0.01 ms a step: the field is not even
made until it rains); in 60 mm/h ~35–39 ms a step of 0.25 s (2 sub-steps; the earth once a second),
~140–160 ms a simulated second, ~27 ms a step while it drains after; the open water's look every 2 s ~0.6 ms.
Against the voxel world of that size (~2 s a simulated second on the CPU) a few per cent.

## A cenote

world/gen/terrain/cenote.js (its numbers src/files/rules/cenote.json), sim/cenote.js, render/cenote.js. A sinkhole in an island's limestone with the sea's water in
it and a flooded passage out to the sea. **Use it**: `?scenario=cenote`; the `island` model's `cenote`,
`cenoteX`, `cenoteZ`, `cenoteRadius`, `cenoteRim`, `cenoteDepth`, `cenoteHeading`, `cenoteBend`, `cenoteFish`,
`cenoteWet`. It adds no water, weather or renderer of its own kind: each part goes through the shared one.

| what | whose it is |
|---|---|
| the pool, the passage's water | the sea's (`waterAt`: kind `sea`); under the land `waterAt(…, { from })`, or `floodedAt(w, x, z)` → `{ kind: 'cave', surface (the roof), bed, depth, level, cave: true }` |
| the pool's surface | render/ocean.js (its `uStill` region: a third of the swell, no swash) |
| a jump's splash, cavity, bubbles | `startPlunge` / `intoWater` (sim/waterBody.js) |
| drops off the roots, the pours' feet | `w.drips` (render/rain.js, as the eaves'), `pressCavity` (the wave field) |
| the mist and the sun's shafts | a weather zone (`C.zone`: `fog`, `shafts`, `base`, `open: [rim, radius]`) in the media pass (render/media.js `uZ4`) |
| the sun's patch, the caustics, the passage's dark | render/waterSurface.js `setWaterCenote`, `addUnderwater` (`uWCen`, `uWCenSun`, `uWCaveA`, `uWCaveB`) |
| the roots and vines, the pours | render/cenote.js `CenoteRenderer` (two meshes, `cullStatic`) |
| the jumper, the diver | sim/acts.js actors (`jumpIn`, `caveDive`) |
| the fish | sim/seaLife.js (three areas the island brings; a school's `roam`) |

`world.cenotes[i]`: `{ c (the pool's middle on the sea's level), r (the opening), rBelow (the pool under the
lip), rim, floor, roof, sea, width, dir, path (the passage's middle line, a point a metre, from the pool's
middle out past the exit), mouth, middle, exit, length (m under rock), jump, stairTop, stairFoot, stairLow,
zone, wx }`.

`C.wx` (sim/cenote.js `stepCenotes`, `CENOTE_WX`): `store` (mm of rain the table holds), `run` (l/s into the
shaft while it rains), `drip` (l/s dripping after), `wet` (0..1 the walls), `mist` (0..1), `sun { lit, spot,
floor, elevation, strength }`, `drips [{ x, y, z, to, rate }]`, `streams [{ a, x, z, top, w, flow }]`.

- `cenoteSites(C)`: the hangers (roots, vines) and the lip's low places, seeded: the simulation's drips and the
  renderer's meshes are the same sites.
- `sunInCenote(C, sunDir)`: the share of the opening's disc of sunlight that lands on the water, where its patch
  lies on the water and (refracted, n 1.333) on the floor.
- `cenoteAt(w, p)`, `inPassage(C, x, z)`: which cenote a point is in.
- `jumpIn(sim, e, C, o)`, `caveDive(sim, e, C, o)`: the acts (C.jumps, C.dives count them; C.lastJump).

Tiers: render/quality.js `cenote` (0..3: what hangs, the pours, the drops; render/cenote.js `CENOTE_TIERS`).
Limits: [PLAN3 EZ](../../plans/history/plan3-eo-ez.md#phase-ez--the-cenote-a-sinkhole-on-the-island-the-seas-water-in-it-a-flooded-passage-to-the-sea) "Left".

## The voxel water's own flow (FEAT-26)

Stage 1 of [FEAT-26](../../plans/PLAN.md#feat-26). The voxel water (ponds, a flooded room, water from a breach;
sim/simulation.js `structure`: a cellular liquid, a cell a step by chance) has a velocity of its own, on its columns
(sim/voxelFlow.js; numbers src/files/rules/voxelFlow.json):

- **The columns.** Each step after `structure`, the free water voxels (liquid water, not falling, not in a vessel) are
  gathered into columns from the step's list of movers: a column's water is its top run of voxels, its depth their fill
  × h, its bed the lowest one's floor. A dry column beside a wet one has its floor (the first solid down).
- **The faces.** Between two columns a discharge per metre q (m²/s), the local inertial form of the shallow-water
  equations as the sheet's (sim/runoff.js): driven by the surfaces' difference less a dead band of one voxel (a level
  pond's one-voxel steps drive nothing), slowed by Manning's n (0.03), no faster than twice the shallow wave speed,
  through the layers open on both sides; only a wet column gives. Within the dead band what is left of q dies away over
  `bandDamp` s. Sub-stepped by the waves' stability limit (0.7·h/√(g·d), at most 8 a step). All faces' discharges are
  worked out from the columns as they stand, then carried (a sweep that moved water as it went would carry it along
  its own direction).
- **The voxels moved.** What a face has carried moves as whole voxels: the giving column's top voxel to the first free
  cell of the other up to its height (`w.moveVoxel`, the solids' list kept in step). The water is moved, never made or
  lost. A column that gets water joins the field in the same step, and the water that crossed carries its momentum to
  the next face the same way: a breach floods with a front (the test channel's metre-deep reservoir: ~1.7 m/s over the
  first three seconds against ~0.7 m/s for the cellular water alone). No room on the other side though its water is
  lower (a hull, a wall): the face is shut. A covered column (a solid right over its water: a car's or a boat's hull, a
  roof) has no head across its faces: its water is under the pressure of the water round it.
- **The velocity.** Each wet column's discharge (the mean of its faces each way), over the depth, across the column and
  its eight neighbours, capped: `voxelFlowAt(w, x, z)`. It is the one current's (sim/stirrers.js `waterStirAt`): the
  buoyancy's drag (physics/forces.js `buoyancy` flow: crates, debris, a box), the men wading and swimming
  (sim/wading.js), boats, blood and bubbles read it; a body asleep where the water runs is woken (the rigid bodies'
  world and every world sim/waterBody.js `waterForces` serves). The drawn flow (render/smallWater.js `smallWaterFlow`,
  the voxel water's `aIWF` per corner) reads it off the water paths.
- **A parked car** standing in it (sim/waterForce.js `carsInWater`, every 0.25 s; the sheet's too): `carWater` lifts it
  by its hull's volume under the water, cell by cell over its footprint (3 × 2): its sealed lower body from its floor
  (0.2 m) to its sills (0.7 m) at 85 %, its cabin over the sills at 60 % with its air let out over ~150 s while the water
  stands over the sills; the water's drag against bobbing and the current's (read round its hull, 0.4 m out: the water
  under it is covered) on its side or end. Its tyres bear what the springs carry (physics/carCore.js), and its hold at
  rest (sim/carPhysics.js) holds only as far as that load's grip outlasts the slope, the wind and the water's push: a
  car in a metre of water floats off and goes with the current; in 40 cm it stays parked.
- **Asleep while still**: no face driven, no flow over 3 cm/s, it sleeps 0.5 s between looks at its voxels (a level
  pond: a look and back to sleep).

**Costs** (node, h 0.25): the test channel's flood (~600 wet columns, 4 sub-steps) ~0.7–0.9 ms a step; a basin of
~3000 wet columns breached ~2.5–3.5 ms a step while it runs; a level pond 40 × 40 m a metre deep (100 k water voxels)
~3 ms a look every 0.5 s (~1.2 ms a step on average at the 0.2 s step), nothing between looks; more than 60 000 wet
columns: not run (the water stays cellular). test/voxelFlow.test.js: the face law, the breach's front against the
cellular water, the water's voxels and fill unchanged over 60 steps, a floating box carried off (not without the
flow), a car floated off in a metre and parked in 40 cm, the costs.

**Left for later stages**: turbines, and a wheel's work driving something (millstones, saws); hydrostatic pressure on
a dam's or a hull's voxels; voxel tubs (containers as voxels, their hollow's lift counted); the sheet's beams (the
sheet is 2.5-D: a beam over a column is its floor); and of this stage: the flow is per column (no flow under a
covered column; water under a lifted hull refilled by the cellular spread), the water is moved in whole voxels (a film a
voxel deep stands, settled by the cellular spread), the column flow and the sheet are still two models at the bank.

## Limits

- The voxel water's flow is per column ([its own flow](#the-voxel-waters-own-flow-feat-26)): a breach floods with a front,
  not a 3-D flow.
- The run-off's sheet and the ponds' voxels are two models joined at the bank (a pond rises a voxel layer at a
  time, its surface spreading by the voxels' own slow random walk; the sheet over the banks is handed back to
  the run-off every 2 s).
- The voxel ground's moisture under a sheet is not the sheet's soaking (two soil stores); the evaporated water
  does not go into the air's humidity; a river's own source (sim/river.js) does not feel the rain.
- No undercutting of banks, no landslides (the mud is laid a voxel at a time where it settles).
- A big mudflow is not a force like a tsunami's bore: its flow's speed and pressure do not shove parked cars,
  loose objects, trees or agents as one mass (the sheet's current reaches people, loose bodies and cars only by
  its drag, and a car only where the water stands over its sills), and it does not rip a tree out of the
  ground (the trees are voxels the sheet runs past) (FEAT-197).
- Water paths (FEAT-235 W1, WP-W5): the flow round what stands in a stream is a formula (potential flow past a
  disc and an empirical wake, scaled by the share of the depth a rock under the surface takes), not the voxel
  water moving. A reach's slope and its wave are its surface's shape over its level (the volume one number per
  reach), not a wave equation: no reflection at its foot, no wave from a weir's spill or a lock's paddles. Loose
  things knock against each other in the stream only (not afloat in a whirlpool, not on land), as discs and
  capsules, without spin from the knock.

## The water works' gate and sheet

The sluice gate's leaf swings in the water: the water it carries and its drag, the levels it feels smoothed (the
`gate` block of props/water/sluice-gate). The ground's sheet of water is stepped 15 times a second while it runs and drawn
at each step (src/files/rules/waterSheet.json), 4 when still (FEAT-298).

## The water wheels drawn

A water wheel (props/water/water-wheel, and the mill's, buildings/mill) is drawn as its model, turning at the
simulation's angle (render/waterworks.js): two felloes with an iron band inside each, the arms from the hub, the paddles
across between them and, on an overshot wheel, the shrouds and the sole board that close them into buckets, with the
water in each; the axle through the hub (the layout's hidden axle, its size). Its shapes come from the placement's
radius, width, paddles and paddle depth and the entry's `wheel` block (the felloe, band, arm, hub, board sizes, the
segments near and far, the looks: kinds of the material library), laid by models/wheelDrawn.js `wheelShapes`. The wheel
has no voxels of its own: the water's push on it is the mill's (sim/river.js, sim/waterForce.js); its piers, axle and
flume are hidden voxels (simulated, collided with) drawn as their boxes (FEAT-298). Further off fewer segments and no
bands; far off nothing (render/lod.js `WHEEL_LOD`). test/waterWheelDrawn.test.js (FEAT-324).

## Where the water works' water comes from

Every water in the waterWorks scene is a thing you can see and edit (FEAT-325):

| Water | Where it comes from | Edited in |
|---|---|---|
| The head race (450 l/s) | A spring at its west end: a water path of the terrain, kind race, stone | Terrain › Polyline › 〰 River |
| The undershot wheel | The head race's current at its axle (sim/river.js) | the wheel: Add › Water › Water wheel; its race in 〰 River |
| The wheel leat (35 l/s) | A spring at its west end: a stone channel on its bank, its level at the overshot wheel's flume | Terrain › Polyline › 〰 River |
| The overshot wheel's flume | The leat's water at its head, up to the wheel's own `flow` (its `flumeLength` puts its head at the leat's end) | the wheel |
| The pond feed race (1.6 m³/s) | A spring at its west end: a timber race on the bank west of the pond (a terrain of its own) | Terrain › Polyline › 〰 River |
| The pond | Only its flume: the feed race's water carried over its back wall, up to the flume's flow (1600 l/s); shut while the flushing gate is open | Add › Water › Flume |
| The pump, the pipes | Their own flow (a spout: flow, speed, from, until) | Add › Water › Spout |
| The hoses | Their own flow (a hose jet: flow, speed, from, until) | Add › Water › Hose jet |
| The cistern by the pumps (1.1 m of water) | Its pipe from a spring (20 l/s) and a water path ending at its back wall, if any | Add › Water › Cistern |
| The water butt by the cistern | The cistern's flume (40 l/s at most, what the outlet passes by its head) | Add › Water › Flume |

A **flume** (props/water/flume, library/models/flume.json) is a timber trough on trestles: its head (x = 0) at the
end of a water path, its lip `length` m on, its floor `height` m up. It takes the water of the path whose last station
is within 1.5 m of its head and 1.2 m of its height (sim/waterForce.js `pathEndingAt`), up to its own flow
(`spoutFlow`); at no path's end it pours its own flow. An overshot wheel's flume does the same from its head. A feed
whose lip is over a pond with a flushing gate is shut while the gate is open (`feedGate`). The sluice's `refill` (a
stream into its pond from nothing visible) is still read for old scenes; the waterWorks scene's is 0.
test/waterSources.test.js: the pond gains water only from its flume, what the race brings up to the flume's flow; the
wheels take theirs from the head race and the leat.

A **cistern** (props/water/cistern, library/models/cistern.json, sim/cisterns.js; FEAT-325) is a stone tank on a
plinth whose water is the shallow-water sheet's over its floor (laid to its `depth` at its first step), drawn as the
sheet's water: its level is what it holds. A flume whose head is within its entry's `reach` (1.5 m) of its outlet (the
timber stub through its front wall, +x) and `rise` (1.2 m) of its height takes its water from it (`cisternAt`, before
`pathEndingAt`): the outlet passes Q = cd·A·√(2·g·(d − sill)) (`outletFlow`; cd 0.62, A 0.06 m², the entry's `cistern`
block), the flume carries that up to its own flow, and what it carries is taken out of the sheet over the floor
(`drawFrom`, never below the sill): it empties, its flow falling with its head, dry at the sill. It is refilled by its
pipe (`refill`, l/s) and by a water path ending at its inlet (its back wall's top), poured over its floor. Its keeper
(`keeper`, `low`, `high`) shuts the outlet when its water is down to low and opens it again at high: the waterWorks
scene's runs its flume into a water butt for about two and a half minutes, stops, fills again for about two, and goes
again. test/cisterns.test.js.

The **linings** of the paths (stone, timber) are drawn as a mesh of their own (render/pathLinings.js `PathLinings`,
made with the waterworks' renderer, render/waterworks.js; FEAT-325): along the path's stations (sim/river.js's, in the
world) its bed at the bed, its walls up to the water's level plus the bank height, its copings out over
`coping` (0.57) of the bank band (the share the terrain paints as masonry or planking), and a skirt from each
coping's edge `skirt.out` m out and down to `skirt.sink` m under the ground there (the first solid not drawn apart:
the smooth ground beside it). A closed end (a spring's) has a wall across the water and the coping round it; an end
at a flume's head is open. Its voxels (the terrain's own in its band and `margin` past it, from `below` layers under
the bed up: the ashlar or oak and the earth under them, never water, never another object's) are drawn apart:
`world.drawnApart`, a mask the render alone reads (render/worldSurface.js, render/voxels.js leave them out); the
simulation, the sheet's water, the physics and the snow keep them as they are (F_HIDDEN, which they read, is not
used). Materials: render/materials.js `stone` and `wood` (the lining's colour, uv in metres). Numbers:
src/files/rules/waterPaths.json `lining`.

An **open end's round cap** (WP-WATER4; the terrain paints a path's channel round past its last point, a half width
on) is drawn as the lining too: the last section's profile turned about its middle through a half turn past the end
(`capSides` sections, 12), its bed a half disc at the bed, its wall up to the bank, its coping and skirt round it, with the
stone's or the wood's material (no new one); its voxels within the coping's edge and the margin of its middle drawn
apart. The **water in a lined band** (its columns: `world.waterApart`) is never drawn as voxels, on every tier
(render/voxels.js `drawnWaterTops`, read by render/voxels.js and render/worldSurface.js): the water's sheet
(render/waterSurface.js) is its surface there, as where the water is seen through. Drawn, on the tiers that do not see
through the water, its voxels' sides showed along the walls. The simulation's water is as it was. Left: the user's look.
test/pathLinings.test.js.

## The one small-water shader

FEAT-335 (the AAA roadmap's [A11](../../plans/history/AAA-plan.md)). Ponds, streams, rivers, canals and the races
(voxel water, render/waterSurface.js `InlandWaterRenderer`) and the ground's sheet of water (puddles, the water
works' pond, run-off, floods: render/rainPuddles.js) draw their surface with one shader (render/smallWater.js): the
patch `smallWater` (`useSmallWater`) brings `SMALL_WATER_GLSL` in, and both call `swFlow`: ripples carried along the
water's flow (two layers half a period apart, so the pattern never stretches), rougher and with streaks of foam the
faster it runs, over the optics of render/waterOptics.js (refraction through it to the bed, absorption and scattering
by its depth, the Fresnel mirror, the sun's glint). The sea keeps its own (render/ocean.js).

The voxel water's flow (`aIWF`, per corner of its columns) comes from the water paths (`smallWaterFlow`): along the
nearest station's direction within its channel, at the simulation's speed there, or its kind's before it has run
(stream 0.4, race 0.8, channel 0.6, canal 0.1 m/s), slower towards the banks; none on still water (a pond, a basin, a
path with no source, below a shut gate). The sheet's flow is its own (sim/runoff.js). Numbers: src/files/rules/horizon.json
`smallWater`. test/horizon.test.js: the waterWorks scene's four paths drawn with their flow along them, the river bank's
and the terrain water's ponds still, the sheet and the voxel water the same shader.

The waterfall's sheet and the river's streaks over it (render/waterworks.js) are drawn over the water as before, and a
whirlpool's funnel (render/stirrers.js); a cenote's pool is the sea's (it is under the sea's level).
