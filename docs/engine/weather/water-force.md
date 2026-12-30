# Water with weight and force: currents that push, containers, spouts, sluices, wheels

The water carries its mass and its momentum into the mechanics, through the one water (sim/waterBody.js), the
one current (sim/stirrers.js `waterStirAt`) and the one rigid-body world (physics/simPhysics.js, the
furniture's bodies). Nothing here is a water of its own. Files: `src/sim/waterForce.js`,
`src/render/waterForce.js`, `public/library/models/` (the water works' model files), `src/sim/river.js`, `src/render/waterworks.js`.
Showcase: `?scenario=waterWorks` (**Water works**). Tests: test/waterForce.test.js, test/waterStructures.test.js, test/pathReaches.test.js.

**Their shapes** are library objects with parameters (FEAT-235 W2): public/library/objects/props/water/ (`spout`,
`hose-jet`, `sluice-gate`, `reservoir`, `water-wheel`, `tipping-trough`, `weir`, `lock`,
`culvert`), laid for any size ([layouts with parameters](../world/models.md#layouts-with-parameters-a-library-object-for-any-value));
what they pour, push and turn is each model's `pass` here. A sluice gate's pond (`length` > 0: the reservoir's walls,
floor, yard and flume) is laid with it only when a placement asks, as the showcase's does; on a water path (0, the
default) the path's banks are the pond ([structures on a water path](../editor/terrain-tools.md#structures-on-a-water-path)).
A wheel's race is always a water path (FEAT-235 W3: the old `mill-race` object and `raceLength` retired). On a path a
gate, a weir and a lock hold back the path's own water ([a path's reaches](#a-paths-reaches-gates-weirs-and-locks-on-a-water-path)).

History: [PLAN3 FL](../../plans/history/plan3-fa-fn.md#phase-fl--water-with-weight-and-force-flow-that-pushes-containers-that-fill-wheels-a-sluice-a-hose).

## The map: where the water moves, and where it pushes

| Water | How it moves | Its velocity | Pushes |
|---|---|---|---|
| voxel water (ponds, rivers' voxels, a breach's flooding: sim/water.js, sim/simulation.js `structure`) | a cellular automaton: a voxel with a fill (`fuel`) falls, slides down a step or spreads sideways by chance; a hull floods by Torricelli's inflow (`stepFlood`, its fractional remainder kept) | none | nothing by itself (Archimedes on what is in it: `waterBody`, `buoyancy`) |
| rivers (sim/river.js) | its voxels stand in reaches; the discharge Q through every station's section, v = Q / A | per station (`riverCurrent`) | the mills' paddles, floating loose things, swimmers, and every body (below) |
| whirlpools (sim/stirrers.js `vortex`) | a function of time | Lamb–Oseen | the same |
| the sheet: the rain's run-off, a flood, a pond's surge, a spout's water on the ground (sim/rainPuddles.js `PuddleField`, sim/runoff.js) | the local inertial shallow-water equations on the column grid, a discharge per face, sub-stepped by its CFL limit, 4 times a second over its wet box | per column, q / d (`P.vx`, `P.vz`) | through `waterStirAt` (capped at twice √(g·d)): everything reads it |
| drops (sim/zoneWater.js: fountains, hoses) | each on its arc, kg and velocity | per drop | the bodies and men they hit (below) |
| the sea (sim/seaState.js) | waves, tide | the waves' | the boats (their own models) |

## The forces

- **Drag by the relative velocity** (physics/forces.js `buoyancy({ flow, cd })`): each wet sample's linear drag
  is k·(u − v), and the wet part takes the form drag ½·ρ·Cd·A·|u − v|·(u − v) (A = 1.2·V_wet^⅔, at the wet part's
  middle; no more than takes it to the water's speed in a step). Both generators (sim/waterBody.js
  `waterForces`, physics/simPhysics.js) pass `waterFlow(w)`; the flow is looked up only for a body that was wet a
  substep before. A crate in a 2 m/s surge 0.3 m deep: ~200 N; it floats off and is carried.
- **Hydrostatic** (`hydrostatic(d1, d2, b)` = ½·ρ·g·b·(d₁² − d₂²); `hingeMoment(d, H, b)` about a face's top edge
  = ρ·g·b·(d·H·d' − (d + H)·d'²/2 + d'³/3), d' = min(d, H)): on the sluices' leaves.
- **A jet's momentum**: a drop that meets a body (its box) gives it kg·(v − v_body) (never downwards: it spreads
  off); a man takes it on his chest (a cylinder of 0.3 m, his height): the push held over `JET.hold` s past
  `JET.knock` (180 N) knocks him over (sim/flung.js `fling`, cause 'push'), wet through. A hose of 12 kg/s at
  24 m/s pushes ~290 N.
- **Waking**: every `WAKE_DT` (0.25 s) the furniture asleep in running sheet water (over 3 cm, over 0.15 m/s) is
  woken; a car standing in water (the sheet's or the voxel water's: `carsInWater`) gets `carWater` (its chassis is
  not buoyant: the lift of its hull's volume under the water, FEAT-26; the current's drag on its side or its end) and
  is woken when the water would lift half its weight or runs by it. See [the voxel water's own flow](land-water.md#the-voxel-waters-own-flow-feat-26).

## Containers (a bucket, a water butt, a tipping trough)

A furniture piece whose def has `holds` (files/furniturePieces.js: `R` or `hw`, `hd`, its inner `H`, its floor
`y0`, a `hinge`): sim/waterForce.js keeps `P.container` = { V m³, kg, held, s (the slosh), pour, caught, rain,
poured }.

- **Fills** from a spout's stream that lands in its mouth (`streamOf`: the arc tested against each mouth), a jet's
  drops into its mouth, the rain on its mouth (× how upright), the water it stands in over its rim (a weir,
  1.7·L·Δh^1.5), another container's pour.
- **Weighs**: the body's mass is its own plus the water's (`setMassProps`, its inertia scaled), and the water's
  weight is put at the water's middle (and taken off the body's), shifted to the low side as it tilts by the free
  surface (a²·tanθ / 3d a box, R²·tanθ / 4d a round one) and by the **slosh**: the first sloshing mode,
  ω² = g·k/R · tanh(k·H/R), k = 1.841 (a bucket ~1.7 Hz), damped 8 %, driven by the container's own
  acceleration.
- **Tips and pours**: `heldVolume(spec, up)` is what it holds with the world's up in its frame (the water under the
  level of its lowest lip, 16 strips across its mouth); what no longer fits pours over the lip as a weir (or at
  once when it can hold none), into a container under the lip or onto the ground's sheet.
- **The tipping trough** (`tipTrough`): its axle low and to one side, an iron counterweight below and behind it:
  empty it rests against its stop; at ~45 l of its 100 the water's moment beats the counterweight's, and the
  further it turns the more it leans (the water over the axle, the counterweight's arm shortening); it dumps
  against its far stop (1.95 rad) and swings back. A HingeJoint to the world (physics/joints.js), its limits and
  its friction.

## Spouts, sluices, wheels

- **Spouts** (`w.spouts`: library/models/spout.json, a flume's lip; { p, v, Q, spread, from,
  until, feed }): the stream's arc every 0.5 s (or at once when what it feeds moves) to a container's mouth, an
  overshot wheel's top (`mill.inflow`), a water surface or the ground: the sheet's water there (`pourIntoSheet`,
  across its width for a wide one). A pond's feed (`feed`) is shut while its flushing gate is open. A flume (`head`) takes
  its water from the cistern whose outlet is at its head (`w.cisterns`, sim/cisterns.js: by the outlet's head over its sill,
  emptying it; refilled by its pipe and a path ending at it; its keeper shuts and opens the outlet) or from the path ending
  there ([where the water comes from](land-water.md#where-the-water-works-water-comes-from)).
- **Sluice gates** (`w.sluices`: library/models/sluice.json, and a lock's two, `canalLock`): the leaf is wood
  voxels across an opening in the pond's front wall (or across a channel); the sheet stands against it (`reservoirs`: the pond's water laid on the sheet up to its level
  when the world is whole, `fillSheet`). The depths each side (`up`, `down`), the force and the moment are kept;
  let go at `openAt` or when the force beats `latch` (or `S.release`): its planks leave the grid, the sheet is
  laid again, and the leaf swings on its top hinge, I·θ̈ = M_water − m·g·(H/2)·sin θ − c·θ̇ (M_water the
  hydrostatic moment of its face as it stands, its foot swung up off the sill, and the momentum of the water
  running under it), up to its stop (1.35 rad). A flushing gate (`reclose`): with its pond down to `reclose` m it
  swings shut, its planks come back and its feed opens; full again, it goes again (the showcase's: about every
  1.5–2 min).
- **Wheels** (sim/river.js mills, one degree of freedom: a hinge's):
  - undershot: the current's drag on the immersed paddles, any current and the sheet's surface; on a water path the
    path's flow at its axle (`flowAt`: v = Q / A of its reach there, so it follows the path's flow and what a gate
    upstream lets through); the island's mill is one ([water on the land](land-water.md#the-water-mill));
  - overshot (`kind: 'overshot'`, `turn`): `m.buckets` kg each, the spout's water into the bucket nearest where
    it comes down, held down the loaded side (to ~110° past the top), spilled towards the bottom (`m.spilled`,
    onto the sheet under it), the torque −g·R·Σ m_k·cos a_k, the water's inertia added;
  - `damping` is its load (the work it drives: power = damping·ω²);
  - library/models/waterWheel.json: its piers and axle (its axle `axleHeight` over the bed, or by its kind), a
    flume on trestles over an overshot one (its flow `flow` l/s, as before); its race the path it stands on.

In the showcase (FEAT-235 W3: the wheels on a terrain strip's two races) the undershot wheel turns at ~4 rpm on the
head race's 450 l/s (~0.9 m/s at its axle; ~3.5 rpm in its old race of its own), the overshot at ~9 rpm on 35 l/s
with a load of 650 N·m·s (~10 before: its bucket tips now dip in its tail race's still water); a faster stream turns
a wheel faster (test/pathReaches.test.js).

## A path's reaches: gates, weirs and locks on a water path

FEAT-235 W3, src/sim/pathReaches.js (stepped by sim/river.js every river tick, 0.25 s, before the stations). A
water path's structures (`w.sluices`, `w.weirs`, `w.locks` carrying their path's id: models/voxelizer.js from the
placement's `onPath`) cut it into **reaches**, each with one level (its water's surface), its area (its stations'
widths × their spacing), its banks' top and its floor. Every tick, in 4 steps, each reach's level moves by what
comes in through its upstream structure less what goes out through its downstream one (the first reach fed at the
path's flow, the last running out at the path's end at its own flow when at its own level, Q ∝ depth^5/3):

- **a sluice gate** shut: nothing through (what comes over its leaf's top as over a crest); behind it the reach
  rises to its banks (what comes over them is poured onto the sheet, when the world has one), below it the reach
  runs down. Let go (`openAt`, its latch beaten by the head on it, a keeper): a jet through the gap under its
  leaf, Q = Cd·b·a·√(2g·Δh), v = Cd·√(2g·Δh) (Cd 0.61, a the gap, Δh the head across it); the levels converge and
  the jet slows to the stream. A gate on a path, let go, is drawn up clear (its leaf swung to its stop at
  0.4 rad/s) rather than swung by the sheet's push;
- **a weir**: its reach starts at its crest and spills over it, Q = 1.7·b·(L − crest)^1.5, drowned (Villemonte)
  when the water below is over its crest too;
- **a lock** (`canalLock`): its chamber is the reach between its two gates; its walls and gates as high as the
  upper reach's banks (the path may step down within it). With `cycle` > 0 its keeper works it: the chamber
  emptied by the lower paddles (`paddles` m², an orifice) to the lower level → the lower gate opened (a boat in,
  `cycle` s) → shut → the upper paddles fill it to the upper level → the upper gate opened (`cycle` s) → shut →
  emptied …; each stage an event (`type: 'lock'`); `lockStage(L)`.

No step lets a flow overshoot the levels it evens (a cap per step). The current along a reach is the flow through
it (in at its top, out at its foot: still water at a shut gate's face), and at the structure its jet or the spill
over its crest: sim/river.js reads them (`r.reachQ`, `r.jetV`) for v = Q / A, so `flowAt` (the one current: wheels,
boats, swimmers, what floats) has them. The voxels follow a layer at a time: a reach's stations moved to its level
(rounded to a voxel), the water over a lowered level taken out, a raised one filled by the source at its flow. A
river's columns are marked (`w.riverCols`) so the run-off's stranded-water pass (sim/openWater.js) leaves a shallow
race's water alone.

**Its surface along it** (WP-W5, `reachProfile(r, X, T)`; numbers: src/files/rules/waterPaths.json `reach` and
`manning`): a reach's level is its volume's, and each of its stations stands `X.off` over or under it (their mean,
by the stations' areas, 0):

- **the slope**: from its foot up, each station higher by S·ds, S = (n·Q)² / (A²·R^(4/3)) (Manning's n by the
  station's lining, Q the flow there, A and R its section at the reach's level, at least `minDepth` of water
  reckoned; S no more than `maxSlope`, the whole rise no more than `maxRise` × its mean depth). A reach with no
  flow through it (a shut gate at its foot, nothing coming in) lies level;
- **the wave**: a gate let go (shut one step, open the next) starts one on the reach below it (`X.wave`
  { x, base }): its front runs down at √(g·y) + v (y the reach's depth at its level then, v the flow's speed in);
  the water let in since (the level over `base`) stands behind the front, the reach ahead still at `base`
  (`X.front`, m down the reach); at the reach's foot it is spent.

The voxels follow each station's own height (its reach's level and its `off`, rounded to a layer).

Tests: test/pathReaches.test.js (the W3 behaviour), test/waterPathsW5.test.js (the slope by Manning, level when
still, the wave's front at √(g·y) + v and spent at the foot).

## Drawn

render/waterForce.js: the round containers' staves, floors and hoops (their furniture boxes `hide`: they are the
collision); the water in each container, level with the world, at its fill, narrower as it tilts, hidden past
~55°; the spouts' streams (a tube along the arc, or a sheet across a wide one) and the containers' pours, in the
waterfall's falling-water material (render/waterworks.js: streaks at the stream's speed, whiter low down); a
sluice's leaf of planks and straps swinging on its hinge bar once let go. render/waterworks.js: the overshot
wheel's sole board and the water in each bucket. Culling: cullStatic for the bodies' meshes, cullDynamic for the
streams' rebuilt geometry. The flowing water on the ground is the sheet's own renderer (render/rainPuddles.js).

## Costs

A path's reaches: ~6 µs a river tick (~1 µs a 0.05 s step) for a 36 m path with a gate and a weir, 85–115 µs a
step with its rivers and the water force (node, test/pathReaches.test.js). stepWaterForce 0.1–0.4 ms a step in the showcase (3–4 ms the one step a pond is laid on the sheet); nothing
without spouts, containers, sluices, push jets or water on the ground. The sheet's flow while the pond surges
~2.7 ms a step on average (node; its 4 Hz steps over the wet box, ~5 sub-steps in 1.6 m of water); the sheet laid
again when a gate opens or shuts (a scan of the grid, every minute or two). No grid of its own; the tiers' water
budgets (render/quality.js) are not touched.

## Limits

- The voxel water's own velocity is stage 1 of FEAT-26 ([land-water.md](land-water.md#the-voxel-waters-own-flow-feat-26)):
  a column flow on its voxels, so a breach floods with a front and the flow pushes; not a 3-D flow.
- The sheet is 2.5-D (a beam or a bridge over a column is its floor).
- Containers are furniture bodies (no voxel tubs; their hollow's lift not counted).
- No turbine; a wheel's work drives nothing.
- A parked car floats off on its hull's lift (FEAT-26); its cabin fills over minutes (no doors or windows let it in faster).
- Hydrostatic pressure on sluice leaves only.
- A path's reach has one level (no slope along it while held, no wave down it when a gate opens: the levels move
  together, the voxels a layer at a time). A dam of rubble across a path no longer stops the flow below it when
  the path has structures (the reaches carry the flow). A lock's keeper has no boat to wait for (`cycle` s a gate).
- The showcase's pond and its flushing gate are still the sheet's (props/water/reservoir): its surge runs out over
  the yard as the sheet; a pond as a path's reach does not pour into a yard.
