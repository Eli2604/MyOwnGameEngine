# Water with weight and force: currents that push, containers, spouts, sluices, wheels

The water carries its mass and its momentum into the mechanics, through the one water (sim/waterBody.js), the
one current (sim/stirrers.js `waterStirAt`) and the one rigid-body world (physics/simPhysics.js, the
furniture's bodies). Nothing here is a water of its own. Files: `src/sim/waterForce.js`,
`src/render/waterForce.js`, `src/models/waterWorks.js`, `src/sim/river.js`, `src/render/waterworks.js`.
Showcase: `?scenario=waterWorks` (**Water works**). Tests: test/waterForce.test.js, test/waterStructures.test.js.

**Their shapes** are library objects with parameters (FEAT-235 W2): public/library/objects/props/water/ (`spout`,
`hose-jet`, `sluice-gate`, `reservoir`, `water-wheel`, `mill-race`, `tipping-trough`, `weir`, `lock`,
`culvert`), laid for any size ([layouts with parameters](../world/models.md#layouts-with-parameters-a-library-object-for-any-value));
what they pour, push and turn is each model's `pass` here. A sluice gate's pond (`length` > 0: the reservoir's walls,
floor, yard and flume) and a wheel's race (`raceLength` > 0: the mill race) are laid with them only when a placement
asks, as the showcase's do; on a water path (0, the default) the path's banks are the race and the pond
([structures on a water path](../editor/terrain-tools.md#structures-on-a-water-path)).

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
  woken; a car standing in water deeper than 12 cm gets `carWater` (its chassis is not buoyant: the lift of its
  sealed lower body up to 0.5 m, 85 %; the current's drag on its side or its end) and is woken in a current.

## Containers (a bucket, a water butt, a tipping trough)

A furniture piece whose def has `holds` (models/furniturePieces.js: `R` or `hw`, `hd`, its inner `H`, its floor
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

- **Spouts** (`w.spouts`: models/waterWorks.js `spout`, a race's culvert, a flume's lip; { p, v, Q, spread, from,
  until, feed }): the stream's arc every 0.5 s (or at once when what it feeds moves) to a container's mouth, an
  overshot wheel's top (`mill.inflow`), a water surface or the ground: the sheet's water there (`pourIntoSheet`,
  across its width for a wide one). A pond's feed (`feed`) is shut while its flushing gate is open.
- **Sluice gates** (`w.sluices`: models/waterWorks.js `sluice`, and a lock's two, `canalLock`): the leaf is wood
  voxels across an opening in the pond's front wall (or across a channel); the sheet stands against it (`reservoirs`: the pond's water laid on the sheet up to its level
  when the world is whole, `fillSheet`). The depths each side (`up`, `down`), the force and the moment are kept;
  let go at `openAt` or when the force beats `latch` (or `S.release`): its planks leave the grid, the sheet is
  laid again, and the leaf swings on its top hinge, I·θ̈ = M_water − m·g·(H/2)·sin θ − c·θ̇ (M_water the
  hydrostatic moment of its face as it stands, its foot swung up off the sill, and the momentum of the water
  running under it), up to its stop (1.35 rad). A flushing gate (`reclose`): with its pond down to `reclose` m it
  swings shut, its planks come back and its feed opens; full again, it goes again (the showcase's: about every
  1.5–2 min).
- **Wheels** (sim/river.js mills, one degree of freedom: a hinge's):
  - undershot: the current's drag on the immersed paddles, any current and the sheet's surface (a race fed as a
    sheet); the island's mill is one ([water on the land](land-water.md#the-water-mill));
  - overshot (`kind: 'overshot'`, `turn`): `m.buckets` kg each, the spout's water into the bucket nearest where
    it comes down, held down the loaded side (to ~110° past the top), spilled towards the bottom (`m.spilled`,
    onto the sheet under it), the torque −g·R·Σ m_k·cos a_k, the water's inertia added;
  - `damping` is its load (the work it drives: power = damping·ω²);
  - models/waterWorks.js `waterWheel`: its piers and axle (its axle `axleHeight` over the bed, or by its kind), a
    flume on trestles over an overshot one; with `raceLength` its own race (props/water/mill-race): walls, a bed and
    a head race raised `fall` m to its culvert's mouth before an undershot wheel.

In the showcase the undershot wheel turns at ~3.5 rpm in 260 l/s, the overshot at ~10 rpm on 35 l/s with a load
of 650 N·m·s (~700 W of fall at ~80 %); a faster stream turns a wheel faster.

## Drawn

render/waterForce.js: the round containers' staves, floors and hoops (their furniture boxes `hide`: they are the
collision); the water in each container, level with the world, at its fill, narrower as it tilts, hidden past
~55°; the spouts' streams (a tube along the arc, or a sheet across a wide one) and the containers' pours, in the
waterfall's falling-water material (render/waterworks.js: streaks at the stream's speed, whiter low down); a
sluice's leaf of planks and straps swinging on its hinge bar once let go. render/waterworks.js: the overshot
wheel's sole board and the water in each bucket. Culling: cullStatic for the bodies' meshes, cullDynamic for the
streams' rebuilt geometry. The flowing water on the ground is the sheet's own renderer (render/rainPuddles.js).

## Costs

stepWaterForce 0.1–0.4 ms a step in the showcase (3–4 ms the one step a pond is laid on the sheet); nothing
without spouts, containers, sluices, push jets or water on the ground. The sheet's flow while the pond surges
~2.7 ms a step on average (node; its 4 Hz steps over the wet box, ~5 sub-steps in 1.6 m of water); the sheet laid
again when a gate opens or shuts (a scan of the grid, every minute or two). No grid of its own; the tiers' water
budgets (render/quality.js) are not touched.

## Limits

- The voxel water has no velocity (a pond's voxels push nothing; a breach floods cellularly): what pushes is the
  sheet, the rivers and the whirlpools.
- The sheet is 2.5-D (a beam or a bridge over a column is its floor).
- Containers are furniture bodies (no voxel tubs; their hollow's lift not counted).
- No turbine; a wheel's work drives nothing.
- A parked car is shoved, not floated off.
- Hydrostatic pressure on sluice leaves only.
