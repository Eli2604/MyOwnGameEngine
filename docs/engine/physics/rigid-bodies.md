# Rigid bodies

One shared rigid-body engine for everything that tumbles, rolls, swings or drives, colliding with the voxel
world and with each other; how the voxel simulation uses it (debris chunks, fragments, loose things),
furniture as bodies, and ragdolls (from the rig files). The vehicles on it are in
[Vehicle physics](../vehicles/vehicle-physics.md).

Main files: src/physics/ (index.js, world.js, body.js, shapes.js, collide.js, voxelCollider.js, joints.js,
materials.js, forces.js, simPhysics.js, chunkFire.js, ragdoll.js), src/sim/furniture.js,
src/sim/bodyRagdoll.js, src/operator/ragdoll.js.

## Rigid-body physics (src/physics)

Plain ES modules, no three.js (it runs in the tests as in the browser), deterministic (no `Math.random`:
`world.rng` is seeded).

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

- **Bodies** (`body.js`): dynamic, static or kinematic (`setKinematicTarget`); the pose is the centre of mass
  position + a quaternion; mass and the full inertia tensor from the shape and a density (or a mass the
  tensor is scaled to; a voxel set from its voxels' own masses); linear / angular damping, gravity scale,
  collision filter `{ group, mask }`, `material` (a voxel material: friction and restitution come from it),
  rolling resistance; `applyForce / applyImpulse / applyTorque`, `velocityAt`, `toWorld / toLocal`,
  `setPose`, `interpolated(alpha)`.
- **Shapes** (`shapes.js`): `Sphere`, `Box`, `Capsule` (any segment), `ConvexHull` (from points, coplanar
  faces merged), `cylinderHull` (drums, barrels), `Compound` (child shapes with poses), `VoxelSet` (a chunk of
  voxels: mass from every voxel, collision from its surface voxels and outer corners). `shape.samples()`
  gives volume points for buoyancy.
- **Collision**: sweep and prune over x (`world.js`), then `collide.js`: analytic sphere / capsule pairs,
  closest-feature sphere and capsule against polyhedra, separating axes with face clipping for polyhedron
  pairs (up to 4 points per normal patch), compounds child by child. Against the world (`voxelCollider.js`):
  spheres against each solid cell near them with the normal components that point into a solid neighbour
  dropped (a flat voxel floor has no seams to catch on); polyhedra / voxel sets by their corners in solid
  cells (out through the cell's nearest open face) and the grid's exposed corners inside them; speculative
  contacts within a margin that grows with the speed; a heightfield `ground(x, z)` can stand in. Liquid
  voxels are not solid.
- **Solver**: sequential impulses with warm starting (contacts matched to the last substep's by position),
  Coulomb friction on two tangents (μ = √(μa·μb) from `physics/materials.js`, which derives friction and
  restitution from the voxel materials' mechanics in `sim/materials.js`: shape class, hardness, loss factor;
  measured values for ice, rubber, steel, soil...), rolling resistance and spin friction, Baumgarte position
  correction above a slop, then a relax pass without it (no bounce from pushing apart), and restitution
  e = √(ea·eb) for contacts closing faster than 0.5 m/s (applied as a velocity target per contact before the
  solve, all of a manifold's points together).
- **Joints** (`joints.js`): ball (optional swing cone and twist limits, joint friction), hinge (angle limits,
  motor, friction), fixed, distance (rod) / rope (max only), slider (limits, motor), spring (`SpringJoint`: a
  coil spring and damper between two points, its force on both bodies each substep, bump and rebound stops
  as rows: the SUV's struts, `physics/suspension.js`); all breakable (`breakImpulse`).
- **CCD**: a body moving more than half its inner radius in a substep is swept as its inner sphere against
  the grid and the other bodies and stopped at the first touch (a fragment at 400 m/s does not pass through a
  one-voxel wall).
- **Sleeping**: islands (contacts and joints); an island whose bodies have all been slow for 0.5 s sleeps; a
  moving body touching it, a joint or an impulse wakes it.
- **Water**: the `buoyancy` force generator drags a body by its velocity relative to the water's current and
  puts the form drag on its wet part; containers that fill, weigh and tip, jets that push, sluice gates:
  [Water with weight and force](../weather/water-force.md).

**Budgets**: in the tests 200 scattered bodies settle and sleep at a few ms per fixed step while awake
(about 7 ms mean on a busy laptop) and well under a millisecond asleep; a dense pile is one island and
sleeps only when all of it is still. `PhysicsWorld.stats` has bodies, awake, sleeping, islands, contacts,
pairs and ms per step.

## In the voxel simulation (physics/simPhysics.js)

`enableRigidBodies(sim)` (or a scene with `rigidBodies: true`) gives the simulation `sim.rigid`. The app turns
it on for every scene (main.js sets `SIM_OPTIONS.rigidBodies`, sim/createSimulation.js); `?rigid=0` turns it
off; the tests and headless runs keep the voxel-by-voxel fall unless they ask.

- **Debris chunks**: what the structure pass finds detached (`checkSupport` → `F_FALLING`) is grouped into
  face-connected pieces; a piece of 3..1500 voxels (not glass) becomes one `VoxelSet` body. Its voxels leave
  the grid with all their state (`sim/movingBody.js` `makeMovingBody`: temperature, char, burning,
  colour...), it tumbles, bounces, hits (impact events and sounds) and comes to rest; asleep it is stamped
  back where it lies (`restamp`), whole, still charred or burning, and the structure check takes it from
  there. In flight `world.rigidChunks` lists them and `render/debris.js` draws their voxels at the body's
  interpolated pose. Single voxels, glass and anything over the budget fall voxel by voxel. Budgets:
  `maxBodies` 120 chunks at once, `maxVoxels` 1500 per chunk; a chunk that does not settle in `maxAge`
  seconds is stamped where it is.
- **Fire in flight** (`physics/chunkFire.js`): a chunk's voxels are off the grid while it flies, so
  `stepChunkFire` burns them where the body is, with the solid pass's laws for a voxel with exposed faces
  (fine fuel by its residence time, bulk fuel by its regression rate, faster the hotter the surface and the
  faster the air rushes past): the fuel goes down; the heat (`airQ`, `flameAcc`, radiation), the smoke and the
  oxygen used go into the air cell each burning voxel passes through (a trail of flames and hot smoke);
  neighbours on the chunk heat and catch, burnt-out voxels turn to their residue, the rest cools towards the
  air it flies through. The restamp puts it back burning with the fuel it has left. `render/flames.js` draws
  flames from the burning voxels of chunks in flight (every fire's flames follow the scene's light:
  `flameAdapt` of `sceneWhite`, 1 at night, ~0.4 in the afternoon sun; no particle wider than
  `FLAME_MAX_SIZE`; the smoke lit `SMOKE_LIT × sceneWhite`). The same function burns any voxel set off the
  grid: [The ship on the engine](floating.md#the-ship-on-the-engine).
- **Floating debris**: a buoyancy force generator on the world's water level (water voxels,
  `world.sea.level`): a wooden chunk in a pond floats; afloat it stays a (sleeping) body, not stamped back.
- **Loose things** (`world.loose`: drums, gas cylinders, crates, the training dummy): knocked by an impact
  or a blast (`sim/impact.js`, `sim/explosions.js`) they become bodies of their shape (box, 14-sided drum,
  capsule) that tumble and land; `o.p` / `o.rot` follow the body (`render/loose.js` draws them). A dragon
  picking one up takes it off the physics.
- **Fragments**: `sim.rigid.launchFragment({ p, v, size | points, material, mass, temp, thrust })`: a hull
  body with continuous collision and air drag (½ρ·Cd·A·v², a quarter of its surface as the tumbling piece's
  projected area).
  - A burst vessel hands its shell over here (`sim/vessels.js`): a gas cylinder's steel (its real mass and
    wall) tears into its two dished ends and two or three lengthwise strips (curved plates), sharing a tenth
    of the burst energy by mass (tens of m/s, as BLEVE fragments fly); the valve end goes up its axis and,
    with the liquid still in it flashing out of its open end (5 % of the contents, u = √(2Δp/ρ), for 0.5 s),
    rockets; each piece is as hot as the wall it was. A voxel vessel's shell (a car's tank) is torn into
    sectors of its own voxels.
  - A fragment's hit (`fragmentHit`) breaks glass, cracks brittle material, plugs a hole through a thin wall
    when it carries the perforation energy (≈ π·a·t²·σ/2: a board or a sheet, not a 10 cm plank or masonry)
    and goes on through, and, hot, lights what it hits or lies on; it cools by convection and radiation.
  - `world.rigidFragments` lists them (`render/debris.js` draws each hull, glowing while hot). Without
    `sim.rigid` (the headless default) the shell voxels fly as voxels.
- **Explosions**: `explode()` pushes every body in range (`physics.explosion`, with the v0 law it throws
  voxels by).
- **Impacts**: each over 15 J becomes a `world.events` `{ type: 'impact', kind: 'rigid', materials, energy,
  speed, mass, pos }` for the sound (audio/sound.js) and a noise the guards hear; `sim.rigid.onImpact(fn)` has
  the raw events (for the material-impact synthesis: [Sound from physics](../sound/physics-sounds.md)).

## Furniture as bodies (sim/furniture.js)

A model's `built.furniture` (the catalogue `files/furniturePieces.js`, its pieces a file: `public/library/tables/furniture-pieces.json`, each piece's options and defaults, its parts as boxes, cylinders and legs of "=…" numbers, read before a world builds by `files/simFiles.js`, FEAT-226; one piece a scene object:
`furniturePiece`; a whole house: `furnishedHouse`; the city's flats: `world/gen/city/furnish.js` with `bodies`) is a
list of pieces `{ kind, def, p, yaw }`, each a few boxes of its materials in its own frame (origin on the
floor under its middle, front at +z). `createSimulation` makes them bodies of the simulation's rigid world
(`initFurniture`, turning `sim.rigid` on) before the fires start.

- **The body**: a `Compound` of its parts (a round part an eight-sided hull: a vase rolls), each part's mass
  its material's density × volume × fill (a bookshelf's carcass, a hollow pot): a wooden chair ~8 kg, a
  three-seat sofa ~80 kg, a bookshelf ~28 kg, a book ~1 kg, a double bed ~130 kg. Friction from what it
  stands on (its lowest part's material, `physics/materials.js`), restitution at most 0.2. Group
  `FURNITURE_GROUP` (cars, debris and other furniture meet it; the people's car-only bodies do not).
- **Set down and asleep**: each starts where the model put it, set onto the voxels under its footprint (up
  onto a rug, down onto a worktop a voxel lower), out of a wall or a curtain it was put into, and what stands
  on or in another piece (a vase on a table, books on a shelf, a TV on its stand) moved with it. All asleep:
  no integration, no contacts; a moving body that touches one, an impulse, a blast, or the floor under it
  burnt or blown away (looked at when the grid changes, at most once a second) wakes it. It falls, slides,
  tips over its centre of mass, stacks, and sleeps again when still (0.5 s slow).
- **Pushed**: a man walking into a piece shoves it at his hips' height (or its top): a force by how far he is
  into it and how fast (~1800 N/m, 120 N per m/s), no faster than he goes (a light thing is carried along,
  not flung); up to 300 N for you or a man running, 70 N for one walking calmly, who brushes only what
  stands on the floor (a chair slides a little, a table stays, the plates on it are left alone). A chair
  shoved hard slides and, let go at speed, catches its feet and goes over (when μ·h > b: its friction times
  the height of its centre of mass over half its base); eased off, it stops on its legs.
- **Breaking**: glass and china (`def.breaks`) shatter when a hit's speed change (the impulse over its mass,
  or the closing speed) passes 2.6 m/s (glass) or 3 m/s (china), twice that onto something soft (foam,
  fabric, a rug, leaves, soil): a vase knocked off a 0.76 m table or a glass dropped from a metre breaks, one
  from 8 cm does not. Its body goes, its shards fly on with its velocity (`w.shards`: `sim/windows.js` steps
  them, `render/windows.js` draws them; china as coloured pieces), with the glass-break sound (a `glass`
  event) or a ceramic shatter (an `impact` event); a pot's earth spills (soil voxels). A blast within
  1.5 × its radius breaks them too. A lamp's bulb breaks in a 2.5 m/s knock or when the lamp falls over (its
  light goes out); a TV's screen cracks at 3.5 m/s.

### Fire, coupled through the air grid

Each combustible part keeps its own surface temperature, fuel and char. Where the part is now (the body's
pose: the fire moves with it) up to three points along its longest side read their air cells: the gas
temperature (in a flame the flame's, up to ~900 °C) and the near (blurred) radiation field. Where the air
cell is half floor (a floor of thin boards) it reads the cell over it. What heats its exposed surface, per m²:

- **convection** from the gas round it, 12 W/m²K;
- **the flames' radiation**, by distance and view: every flame of the fire (the voxel fire's and the burning
  furniture's: `sim/farRadiation.js` gathers them into ~1.2 m blocks once a second, `radiantSources`) is a
  point source, χr·Q / (4π d²) with χr = 0.3 (no nearer than 0.6 m), on each face of the part by its cosine,
  shaded by what is solid in the way (the line marched voxel by voxel: a wall, an unbroken pane, a floor of
  boards). A 1 MW flame gives 10.6 kW/m² at 1.5 m, 24 at 1 m (`pointSourceFlux`);
- **the hot layer** over it (`layerFlux`): the air column from its top to the ceiling (its first solid voxel)
  marched cell by cell, each radiating εσ(T⁴ − Ta⁴) through what is below it, its emissivity from its smoke
  (1000 m²/kg of soot) and the hot gas' own (0.1 /m), and the ceiling's surface through all of it: a smoky
  layer at ~500 °C puts ~20 kW/m² on the floor's furniture, as before a flashover;
- the face taking most of the flames and the layer counts (at least half the near field), looked at four
  times a second; it loses εσ(T⁴ − Ta⁴) by its own radiation.

**Thermal inertia** is its material's: the heat capacity behind each m² down to the depth the heat soaks in
over a minute, √(α·60 s) (α = k/ρc: foam ~5 mm of 60 kg/m³, ~450 J/m²K; fabric ~690; pine ~3 mm of
500 kg/m³, ~2500), or half a thin part (a lampshade, a plaid). It catches (**piloted**: the room's flames
light the gases it gives off) at its material's ignition temperature; its critical heat flux is ~8–9 kW/m²
for foam and wood: upholstery near a burning sofa catches in tens of seconds, a wooden table top in a minute
or two. A piece far from any fire is looked at four times a second by its middle (warm gas, flames, more
than 1 kW/m² arriving: then it steps).

**Burning**: a flame front spreads over it from where it caught (~3 cm/s on upholstery, 1 cm/s on wood); it
pyrolyses at its material's `burnRate` over the burning share of its surface (a quarter at most), faster the
hotter (×0.3–1.2) and slower as the oxygen runs low (out below 10 %). Its heat goes into the air as the voxel
fire's does (`airQ` 70 %, radiation `radSrc` 30 %, `flameAcc` for the drawn flames and as a radiant source,
smoke by its material's yield and colour, the oxygen used: `consumeO2Near`), not into one cell but up its
flame: a third where it burns, the rest up Heskestad's flame height L = 0.235·Q^(2/5) − 1.02·D (Q in kW, D
its footprint's diameter; a 1.2 MW sofa's ~2.4 m reaches the ceiling), each level three cells across, what
reaches the ceiling spread along under it; those blocks are kept awake (`w.furnitureHot`,
`sim/activity.js`). Its heat release is in `sim.stats.hrr` (the HUD's; `w.furnitureStats.hrr`, the last
step's), and while anything burns the oxygen regions are updated every air step. A burning chair kicked
across the room carries its fire along. Parts heat each other where they touch; char darkens it
(`render/furniture.js`), and a charred seat is not sat on.

**Collapse**: when less than 30 % of its fuel is left, or the parts that hold it up have burnt through, the
body goes, its remains drop into the grid where it stood as charcoal voxels (burning, ~650 °C; a
non-combustible part as voxels of its material), and from then on it is the voxel fire's; what stood on it is
woken. `sim.ignite(p, r)` (a fire start, the fire tool, a burning brand) lights the parts within r too
(`igniteFurniture`).

**Reference runs**:

- A 4.7 × 4 × 2.5 m concrete living room with a door out (test/furnitureFire.test.js): a two-metre foam sofa
  lit on its middle cushion grows to ~1.5 MW in half a minute; the armchair at its front corner (1.5 m centre
  to centre, ~14 kW/m² on it) catches at ~30 s, the coffee table at ~61 s, the fire peaks at ~3.1 MW, the
  layer reaches ~600 °C by two minutes, and a chair through the door in the next room, 4.2 m away, stays
  cold.
- The furnished house's big open living room (two rooms through an arch, a hall, the stairwell): the layer
  stays ~65 °C with the sofa at ~1.4 MW (the air model mixes the room top to bottom rather than keeping a
  sharp layer), so the spread is by the flames' radiation (the vase's flowers ~18 s, the table lamp ~35 s,
  the coffee table ~64 s; the side table reaches ~270 °C; the armchair 2.4 m off gets ~3 kW/m² and does not
  catch in two minutes).

### Seats, beds and the city

- **Seats and beds** (`world.seats`, `world.beds`, made with the world: `spotsOf`): their point and facing
  come from the body's pose each step it is awake; a piece tipped more than ~30°, burning or charred is not
  `usable` (`sim/acts.js` `seatNear` passes it over, as it does a seat on another floor); who sits on it when
  it goes over or is knocked 25 cm away gets up (`stand`). The city's residents (`world/life/life.js`
  `onFurniture`), at rest sitting or asleep, go onto the nearest free seat or bed of the building's bodies
  (their spot from the room's rectangle, `world/gen/city/indoor.js` `spotIn`): on the seat, 0.47 m over the root, or
  along the bed; with no seat there (knocked over, burnt) they stand about instead.
- **The city's level of detail**: a building's shell in the city's coarse world has no furniture; its inside,
  a place of its own (`world/gen/city/cityPlace.js` `interiorPlaces`, `cityBuilding` detail `full`, param `bodies`),
  has its movable furniture as bodies (a bookshelf's books a row a shelf, one body each), made when you go
  in, all asleep: only the interior you are in has bodies. A band of three floors of an apartment block:
  ~250 bodies. The fitted things (counters, stoves, fridges, baths, toilets, wardrobes, shop shelves,
  lockers) stay voxels.

### What it costs

test/furniture.test.js prints the table (the furnished house, 169 bodies, steps of 1/60 s, on a shared busy
machine: absolute times swing by 2×):

| case | whole step ms | rigid world ms | bodies awake |
|---|---|---|---|
| the house, unfurnished | 23.9 | – | – |
| furnished, 169 bodies, all asleep | 23.0 | 0.000 (does not step) | 0 |
| the 2 s after a grenade in the living room | 101.4 | 20.2 | 57 |
| 2–12 s after (asleep again; the blast's fire and smoke go on) | 54.8 | 0.5 | 0 |

All asleep, the rigid world does not step at all and the furniture's own pass (the fire looked at four times
a second, the shoves) is well under a millisecond. After a grenade ~60 bodies are awake for a few seconds and
the rigid world takes ~10–40 ms a step (compounds against the voxel grid); then they sleep again.

## Ragdolls (physics/ragdoll.js, operator/ragdoll.js)

### A ragdoll is the rig file's

A rig's `ragdoll` section (public/examples/rigs/<name>.rig.json) gives, per part on one bone:

- its body (`a`, `b`, `radius`: a capsule; `shape: "box"`, `half`, `center`: a plate; `shape: "sphere"`),
  the bone's rest position (`rest`), its share of the mass, the part it hangs from (`parent`) and the joint
  to it (`ball`: `at`, `axis`, `cone`, `twist`; `hinge`: `at`, `axis`, `lower`, `upper`, from the rest pose);
- `drag` (a plate's area against the air: wings, fins, sails of skin; ½ρ·Cd·A·v_n² on its thin axis, the
  section's `drag: { cd, rho }`).

The section has `mass` (kg at k = 1), `ageMass`, `frictionScale`, `frictionMass`, damping and `root` (the part
whose velocity is the body's). Lengths are at k = 1 and scale with the item (the dragon's k = length / 9), the
mass by k³ × its age, joint friction by its mass and k. Its `limbs` (two-bone legs and arms: upper, lower,
root, knee, end), `chains` (a spine: its rest points and which part carries each span) and `wings` (inner and
outer plate: root, wrist, tip, how far each folds) say how a pose drawn without a skeleton goes in and is read
back.

| Call | Does |
|---|---|
| `ragdollSpec(section, { k, age, lod })` | the one loader |
| `rigRagdoll('dragon', { k, age, lod })` | a rig's ragdoll (cached) |
| `limpRigs()` | the rigs that can go limp: the dragon, the human, the horse |
| `ragdollPose(spec, { chains, bones, limbs, fold })` | the pose of a creature drawn from its points (the dragon) |
| `Ragdoll.read()` | the generic read-back: bones, chains' points and rolls, limbs' root, knee and end, wings' fold and droop |

`lod: 'far'`: each limb one capsule from root to end with both parts' mass, its lower bone posed with the
upper (the human 7 bodies instead of 11, the dragon 18 instead of 22, the horse 9 instead of 13);
render/enemies.js takes it for a man who dies more than `RAGDOLLS_FROM_FILES.farLod` (45 m) from the camera.

Tests: test/ragdollGolden.test.js runs falls against recorded ones (test/fixtures/ragdollGolden.json: a 9 m
dragon and the man fall exactly so; another size within millimetres to centimetres); test/ragdollRig.test.js
(the horse, horse.rig.json).

**In the Rig workbench** the section is edited under Physics & environment (each part's body, size, mass
share, parent, joint and limits; its mass); its bodies and its joints' cones and hinge arcs are drawn in
View › Physics parts (rig/ragdollView.js); 🫠 Go limp (rig/rigBench.js `goLimp`) drops it on the stage from
the pose it is in (the human's bones follow it; the dragon from its spine, head and fold; another creature
from its rest pose in its frame).

### The human's ragdoll

`createRagdoll(world, spec, { pose, velocity })`: capsules on the bones of a rig, ball joints with swing cones
and twist limits (spine, neck, shoulders, hips) and hinges with angle limits (elbows, knees), built in the
rest pose (so the limits are the body's) and then moved to the pose he is in when he goes limp. Posed with
a part's axis deeper in the collider's solid than its radius (a limb in a floor or a wall), the whole body is
moved the least way out first (`unstick`: up to `UNSTICK.up` 0.6 m up and `UNSTICK.side` 0.4 m aside): a
limb caught in the voxels fought its joints for ever, the dead body twitching and crawling, never at rest,
or pushed out through the floor's far side. One only touching the floor is left as it is. The human's
(human.rig.json, `rigRagdoll('human')`) maps the operator rig (`operator/rig.js` BONES): pelvis, torso,
head, upper and fore arms, thighs and shins, 80 kg.

`FigureRagdoll` (operator/ragdoll.js) hands an `OperatorFigure`'s skeleton over to it, blending from the
animation to the ragdoll in 0.3 s (`RAGDOLLS.blend`); the bones without a part (chest, head, hands, feet) go
limp to their rest pose. `render/enemies.js` does this for every soldier who dies (guards and squads; not
while held by the dragon, on a rope or aboard a helicopter) and for a man thrown alive (by a throw, a rider
off his bike, a climber come off the rock: `m.limp`); these ragdolls live in a render-side world on the voxel
grid (`RAGDOLLS.on`). A body the sim throws (ai/thrown.js) is where the sim has it: the ragdoll gives the
limbs, its hips put each frame on the thrown body's (`m.thrown.c`). Near the camera the sim's own ragdoll
has him and its bones are drawn ([A body flung](destruction.md)).

**Thrown out of a car** (sim/bodyRagdoll.js) the body is a ragdoll in the simulation itself: `throwBody`
builds the rig's ragdoll (human.rig.json's, `BODY_SPEC`, 80 kg, 4 substeps of 1/60 s) in a physics world of
the sim's, the car's cabin a kinematic hull shaped by its crush, and each contact is a blow on the part that
takes it (sim/injury.js). Its bones (`m.body.bones`) are what is drawn: `simBones` → `applyBones` on the
sculpted figure, `posePlain` on a stand-in. The crash, the glass and the injuries:
[The people in a crash](../vehicles/people-in-vehicles.md#the-people-in-a-crash). Ragdolls on a moving deck:
[The ship on the engine](floating.md#the-ship-on-the-engine).

### The dragon

dragon.rig.json's ragdoll, `rigRagdoll('dragon', { k, age })`: straight and level in its rest frame, as its
body plan (`ai/dragon.js` PLAN, bodyRadius) has it at 9 m, scaled by its size: the spine in capsules as thick
as the body (three for the neck, chest, belly, four for the tail) chained by ball joints with cones and twist
limits, and the head; the legs sprawled (a ball at the shoulder / hip, a hinge at the elbow / knee); the
wings as two hinged plates each (the arm plate on a ball joint at the shoulder, the hand plate on a hinge at
the wrist that folds back); 3000 kg at 9 m (∝ k³, the young lighter, the ancient heavier) shared by volume.
Air drag on the wing plates lets them trail as it falls.

When a dragon dies with `sim.rigid` on (`RAGDOLLS_FROM_FILES.on`), `DragonAI.goLimp` builds the ragdoll in the
simulation's world from the pose it died in (the legs as they were, by IK), moving as it flew (`ragdollPose`:
spine, head, legs and wings' fold); every step `limpPose(d, ragdoll)` (ai/dragon.js, on `Ragdoll.read`)
writes its pose back (`d.spine`, `d.rolls`, `d.head`, `d.ragLegs`, `d.ragWing`), so `render/dragon.js` and
the hit zones follow it. Killed in flight it plummets; its first hard hit on the ground is the crash (the
impact, `dragonDown`, the noise, whoever is under it); blasts push it. Without rigid bodies it falls the
non-ragdoll way.

## Limits

- Contacts are matched by position (no persistent features); polyhedron–world contacts sample corners (an
  edge crossing a voxel edge is caught a substep late); capsule–polyhedron uses a line search (fine for these
  shapes, not exact).
- Restamping snaps a turned chunk to the grid (a voxel with no free cell is lost, counted in
  `sim.rigid.stats.lost`); chunk impacts do not crack what they hit.
- The render-side ragdolls are drawn only: the sim's casualty stays where he fell (a man thrown alive, out of
  a car or by a throw, is the sim's body, the ragdoll giving only his limbs).
- Furniture: water from a hose, an extinguisher or a sprinkler does not wet a part (a burning piece goes out
  only for want of oxygen); a plastic part does not melt; the AI walks through furniture (a man walking
  calmly only brushes what stands on the floor), it does not path round it; a piece's fire reads the air at up
  to three points a part (a long sofa's base burns as three); after a blast ~60 awake bodies cost the rigid
  world 10–40 ms a step for a few seconds; a city resident takes the nearest free seat or bed within ~3 m of
  the spot his room gives him (it may be in the next room through a wall).

## History

[PLAN2 K](../../plans/history/PLAN2.md#phase-k--the-house-furnished) ·
[PLAN3 AC](../../plans/history/plan3-m-az.md#phase-ac--throws-with-ragdoll-physics) ·
[PLAN3 DV](../../plans/history/plan3-do-dz.md#phase-dv--one-engine-vehicles-crashes-and-debris) ·
[PLAN3 DY](../../plans/history/plan3-do-dz.md#phase-dy--the-spell-halls-findings) ·
[PLAN3 HB](../../plans/history/plan3-gr-hb.md#phase-hb--ragdolls-from-the-rig-file-rigragdoll)
