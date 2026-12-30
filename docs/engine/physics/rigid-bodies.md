# Rigid bodies

One shared rigid-body engine for everything that tumbles, rolls, swings or drives, colliding with the voxel
world and with each other; how the voxel simulation uses it (debris chunks, fragments, loose things),
furniture as bodies, and ragdolls (from the rig files). The vehicles on it are in
[Vehicle physics](../vehicles/vehicle-physics.md).

Main files: src/physics/ (index.js, world.js, body.js, shapes.js, collide.js, voxelCollider.js, joints.js,
materials.js, forces.js, simPhysics.js, chunkFire.js, ragdoll.js, rigCore.js, vehicleCore.js), src/sim/furniture.js,
src/sim/groundProps.js (the football on the core), src/sim/softBall.js (its soft shell),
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
  contacts within a margin that grows with the speed; a heightfield `ground(x, z)` can stand in (or add to it:
  `fromWorld(w, { floors: true })`, the ragdolls' worlds, take the walk bodies marked `ground` as one, a climbing gym's
  mats and floors thinner than a voxel; null off them, FEAT-267). Liquid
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
| `limpRigs()` | the rigs that can go limp: the dragon, the human, the horse, the other beasts (deer, cattle, sheep, goat, boar, fox, elephant), the dog and the cat |
| `ragdollPose(spec, { chains, bones, limbs, fold })` | the pose of a creature drawn from its points (the dragon) |
| `Ragdoll.read()` | the generic read-back: bones, chains' points and rolls, limbs' root, knee and end, wings' fold and droop |

`lod: 'far'`: each limb one capsule from root to end with both parts' mass, its lower bone posed with the
upper (the human 7 bodies instead of 11, the dragon 18 instead of 22, the horse 9 instead of 13);
render/enemies.js takes it for a man who dies more than `RAGDOLLS_FROM_FILES.farLod` (45 m) from the camera.

Tests: test/ragdollGolden.test.js runs falls against recorded ones (test/fixtures/ragdollGolden.json: a 9 m
dragon and the man fall exactly so; another size within millimetres to centimetres); test/ragdollRig.test.js
(the horse, horse.rig.json); test/ragdoll5.test.js (the other beasts, and since WP-RAGDOLL6 the big cats, the rabbit and
the squirrel).

### The beasts' ragdolls

Each beast goes limp from its own rig file (WP-RAGDOLL5, AAA-23), its joints' ranges by its anatomy, not the horse's:
public/examples/rigs/deer, cattle, sheep, goat, boar, fox and elephant .rig.json (one rig each, its 📦 object the
species'; in the index and the Rig's Object list under Creatures), and the dog's and the cat's in animals.rig.json
(`dog`, `parted`). Each has the horse's parts (hindquarters, barrel, neck, head, tail and four legs in two; the
elephant a trunk on its head too) at its own size (k = 1: the species' shoulder height; its mass at k = 1).

| Beast | Spine | Neck | Head | Tail | Leg ball | Fore lower hinge | Hind lower hinge |
|---|---|---|---|---|---|---|---|
| horse (as it was) | 0.25 | 0.75 | 0.6 | 0.9 | 0.8 | knee −0.05…1.9 | hock −1.9…0.05 |
| deer | 0.3 | 0.85 | 0.65 | 0.7 | 0.85 | knee −0.05…2.0 | hock −2.0…0.05 |
| cattle | 0.2 | 0.5 | 0.55 | 1.0 | 0.7 | knee −0.05…1.8 | hock −1.75…0.05 |
| sheep | 0.25 | 0.6 | 0.6 | 0.5 | 0.75 | knee −0.05…1.9 | hock −1.8…0.05 |
| goat | 0.3 | 0.8 | 0.7 | 0.6 | 0.85 | knee −0.05…2.0 | hock −1.9…0.05 |
| boar | 0.2 | 0.3 | 0.45 | 0.8 | 0.6 | knee −0.05…1.6 | hock −1.6…0.05 |
| fox | 0.45 | 0.9 | 0.75 | 1.1 | 1.0 | wrist −0.1…2.1 | hock −2.0…0.1 |
| elephant (trunk 1.2) | 0.12 | 0.25 | 0.35 | 0.7 | 0.5 | wrist −0.05…1.3 | ankle −0.6…0.05 |
| dog (animals#dog) | 0.4 | 0.85 | 0.7 | 1.1 | 1.0 | elbow −2.0…0.2 | stifle −0.2…2.0 |
| cat (animals#parted) | 0.55 | 0.95 | 0.8 | 1.3 | 1.1 | elbow −2.2…0.2 | stifle −0.2…2.2 |
| tiger (WP-RAGDOLL6) | 0.45 | 0.8 | 0.7 | 1.2 | 1.0 | elbow −2.0…0.2 | stifle −0.2…2.0 |
| leopard | 0.5 | 0.9 | 0.75 | 1.3 | 1.1 | elbow −2.2…0.2 | stifle −0.2…2.2 |
| lion | 0.4 | 0.7 | 0.65 | 1.1 | 0.95 | elbow −1.9…0.2 | stifle −0.2…1.9 |
| rabbit | 0.45 | 0.6 | 0.6 | 0.5 | 0.9 / 1.0 | elbow −1.8…0.2 | hock −0.2…1.6 |
| squirrel | 0.6 | 0.85 | 0.7 | 1.4 | 1.2 | elbow −2.0…0.2 | hock −0.2…2.0 |

Cones in rad (each a twist of its own); a hinge about x, + the foot swinging back. The hoofed and the fox stand on their
toes with the leg's middle joint low: the fore one the wrist (the "knee", folding back), the hind one the hock (folding
forward; the stifle is inside the upper part, as in the skinned beasts' legs, bone 1). A dog's and a cat's two-part legs
have the elbow and the stifle in the middle (their figures' `top` and `low` parts: the paw folds forward in front, back
behind, within the living animal's own ranges, its rig's `jointRanges` low). The ground fit reads the living animal's
ranges from the same rig file, its `jointRanges` beside each joint (WP-ANIM3, round 295; rig/beastGround.js
`beastLimits`, `partedLimits`: the skinned beasts' balls and lower hinges set as their ragdolls'; [each kind's joint
ranges with its joints](../editor/animation-editor.md#each-kinds-joint-ranges-with-its-joints)); a beast with no rig file
of its own takes the horse's (groundIK.json `beasts.joints.fallback`). In the Rig, 🫠 Go limp works on each beast's stand-in (its
species' rig file; a dog's `dogBreeds`, a cat's `partedAnimals`: rig/stage.js) and on its rig item (`rig:deer` …).
Since WP-BEASTLIMP a beast killed in play goes limp on its ragdoll ([land animals: dying](../creatures/land-animals.md#dying):
render/beastLimp.js, its bones following the bodies, frozen at rest), and since WP-DOGLIMP so does a working dog, on
the dog's ragdoll at its breed's withers × its size, under the same cap
([dogs dying](../creatures/land-animals.md#dog-dying)). Since WP-RAGDOLL6 the big cats, the rabbit and the squirrel have
ragdolls of their own too: public/examples/rigs/tiger, leopard, lion, rabbit and squirrel .rig.json (in the index and the
Rig's Object list under Creatures, `rig:tiger` …). The big cats' parts are measured off the cat's figure as the tiger,
the leopard and the lion are drawn (render/animals.js: one shape at the species' shoulder, 1.0, 0.65, 1.1 m; 220, 60,
190 kg), the lion the stiffest, the leopard the most supple; the rabbit's and the squirrel's off their own figures in
metres (1.8 kg, 0.3 kg; the rabbit's hind lower part its long foot lying forward, its tail a scut; the squirrel's long
bushy tail free). Their legs as the cat's: the elbow folds the paw forward, the stifle (the small ones' hock) back,
within its rig's own `jointRanges` low; every joint's rest inside its range. A killed one goes limp in play as a cat
does (beastLimp.json `species`: a big cat at its species' shoulder × its size, the small ones at their size; the
parted map). The 📦 stand-in of `rig:leopard` is the tiger's object (one shape; the library has no leopard). Test:
test/ragdoll5.test.js (the new kinds alongside RAGDOLL5's). Not yet: a dog's ragdoll is the shepherd's shape at any
breed's size; the mouse, the snakes and the birds keep their death pose.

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

## One rigid-body core (ENG-16)

ENG-16 asks for one rigid-body core for vehicles, debris, props and ragdolls; ENG-17 (boats and aircraft) and ENG-135
(one 6DOF hull afloat) go with it. Stage 1 (WP-RIGID1, 2026-12-25) audited every place a rigid body is integrated,
chose the core, and moved the first user onto it.

### The audit: who integrates a rigid body today

"Core" is `PhysicsWorld` (src/physics/world.js). The *shared world* is the one PhysicsWorld of a sim World
(physics/vehicleCore.js `sharedWorld`, which is `sim.rigid.physics` when rigid bodies are on), stepped once a frame
for everything in it (`beginVehicleFrame` … `endVehicleFrame`).

| Who | Integrator | Collision | Contacts | Constraints | How it differs from the core |
|---|---|---|---|---|---|
| **The core** (physics/world.js, body.js) | 6DOF semi-implicit Euler, fixed step + substeps (1/120 s × 1 shared; 1/60 × 2 sim.rigid alone), full inertia tensor, quaternion | sweep and prune; analytic sphere/capsule, SAT + clipping for hulls, compounds; voxel grid (VoxelGridCollider) or a heightfield; CCD by the inner sphere | sequential impulses, warm-started, 2-tangent Coulomb, rolling and spin friction, Baumgarte + relax, restitution √(ea·eb) | ball, hinge, fixed, distance/rope, slider, spring; breakable; islands and sleep | the base |
| **Debris chunks, fragments** (physics/simPhysics.js) | the core (shared world) | VoxelSet / hull vs the grid and the bodies | the core | — | already on it; without `sim.rigid` (headless default) the voxel-by-voxel fall (a cellular pass, not a body) |
| **Loose things** (drums, cylinders, crates, the dummy; sim/impact.js, explosions.js) | the core (shared world) | box, drum hull, capsule | the core | — | already on it |
| **Furniture** (sim/furniture.js) | the core (`sim.rigid.physics`) | boxes, cylinders, compounds | the core | hinges (doors, lids) | already on it |
| **Ground props** (sim/groundProps.js, FEAT-258) | ball: a point, explicit Euler on (x, z) and y with a fixed bounce; cart: kinematic trailer behind its hitch; crate: moved to the pusher's reach | a ground-height probe per step (`groundTop`); a step higher than r reflects the ball at 0.5 | none with bodies | the cart's shafts as a fixed distance | **ball moved to the core in stage 1** (below); cart and crate are kinematic |
| **Ground-trace scenes** (sim/traceRigs.js) | kinematic (the leader walks, the rest follow) | ground probe | none | follow distances | a demonstration, no dynamics |
| **Cars** (sim/carPhysics.js + physics/carCore.js) | the core: a chassis hull in the shared world; the tyres, drivetrain and ESP (carPhysics subStep, 1/360 s) as a force at the ground and a yaw torque each substep | the core (chassis vs grid and bodies) | the core | the springs a force per wheel (spring–damper on env.ground) | on it (`physics: 'legacy'` keeps the old planar model) |
| **The SUV** (sim/suvDynamics.js, 'multibody') | own: a sprung mass (heave, pitch, roll) on four unsprung corners, Pacejka tyres, planar x/z/yaw explicit | env.ground per corner | meets the core cars as a box | its own springs, bars and stops | own model |
| **Bikes** (sim/bikeDynamics.js, 'bike') | own: planar + the lean as an inverted pendulum (h·φ'' = g sin φ + v²κ cos φ) | env.ground | as a box | — | own model |
| **Tanks** (sim/tankDynamics.js, 'tracked') | own: planar skid steering; pitch and roll set from the ground under the tracks (not integrated) | ground under its tracks; crushes by rule (sim/tankCrush.js) | as a box | — | own model |
| **Carts** (groundProps cart, traceRigs) | kinematic | ground probe | none | hitch distance | no dynamics |
| **Boats** (sim/buoyancy.js `stepBody`, sim/boats.js `stepDrift`, physics/boatCore.js) | own, then *tracked*: stepBody heave/roll/pitch by cell Archimedes in stable sub-steps, stepDrift surge/sway/yaw (`b.wy += τ/Iz·h`); the core body given the velocities that take it there (`trackPose`) | the core (the hull's convex hull vs grid, other boats, the carrier's hull) | the core; what it changed goes back into the model's rates (`trackedChange`) | the painter as a rope joint | two integrators per boat (its model and the core) |
| **The helicopter** (ai/helicopter.js, physics/heliCore.js) | own pilot model (wanted velocity and attitude), *tracked* by its core body; a wreck is a free core body | the core | the core | — | flying: tracked; crashed: on the core |
| **The jets** (player/flight.js, ai/flight.js) | own: point-mass velocity integration (thrust, lift by speed, drag), attitude set by the controls / the formation steering | own ground and deck tests | none with bodies | — | not bodies at all (ENG-17) |
| **The frigate's hull** (physics/floating/hullDynamics.js, vehicles/ship/frigateSim.js, frigateWorld.js) | own 6DOF: Archimedes over ~4,700 cells, added masses per axis, body rates explicit (`b.wy += τ/I·h`) | none against the grid; the ram and the bed by law (physics/hullContact.js) | analytic impulses J = (1+e)·μ·v | anchors and lines (lines.js) | own model (ENG-134, ENG-135) |
| **The submarine** (physics/floating/subDynamics.js) | own 6DOF as the frigate's, tanks' water as masses | none | — | — | own model (ENG-135) |
| **Ragdolls: men flung near the camera** (sim/bodyRagdoll.js) | the core, but a PhysicsWorld of their own (1/30 s; three: the flung, the frame, the held) | the grid as vehicles see it | the core | ball and hinge joints from the rig file | own *world*: a ragdoll does not meet debris or cars |
| **Ragdolls: men flung far away** (ai/thrown.js, sim/thrown.js) | own point body (the hips; tilt and spin kept as numbers) | voxel probes (wall, floor) | a wall's bounce by rule | — | a point, not a rigid body |
| **The dragon's ragdoll** (ai/dragon.js) | the core (`sim.rigid.physics`) | the core | the core | the rig file's joints | on it |
| **Drawn ragdolls** (operator/ragdoll.js via render/enemies.js, player/climb.js) | the core, a world on the render side | — | the core | the rig file's joints | drawing only; outside sim/ by design |
| **The catapult's arm** (sim/catapult.js) | own 1-DOF: ω += τ/I·h, θ += ω·h | its stops by angle | — | the pivot | a hinge in all but name |
| **The Rig workbench, the city's cranes** (rig/rigBench.js, rig/stage.js, world/gen/city/cityRig.js) | the core, worlds of their own | — | — | — | tools and builders, not the sim |

What differs, in short: everything that tumbles (debris, fragments, loose things, furniture, the dragon, the cars'
chassis) is already on the core; the vehicles that drive by their own models (the SUV, bikes, tanks) are planar
integrators meeting the core as boxes; the boats and the flying helicopter are integrated twice (their model, then
the core tracking it); the frigate, the submarine and the jets have no body in the world at all; the man-sized
ragdolls are on the core but in worlds of their own.

### The design: one core

The base is the most complete one already there: `PhysicsWorld` (no new integrator). What a user of it has:

- **State**: `Body` — position of the centre of mass, quaternion, linear and angular velocity, mass and the full
  inertia tensor (from the shape and a density, or set: `vehicleCore.setMassProps`), damping, gravity scale,
  material (friction, restitution), rolling resistance, collision filter, sleep.
- **Where its numbers live**: the rig file's `core` block (physics/rigCore.js: `coreOfRig`, `coreShape`,
  `coreBodyOptions`, `coreSurface`): shape (chassis, hull, compound, sphere), material, damping, bounce,
  friction, rolling, mass, inertia. No numbers in code.
- **Integrator**: semi-implicit Euler at a fixed step with substeps (the shared world 1/120 s), velocities first
  then positions, the quaternion by the angular velocity; CCD for fast small bodies.
- **Forces and torques**: `applyForce / applyImpulse / applyTorque` (held for a fixed step) and force
  generators (`world.addForceGenerator`, `body.forceGenerators`) run every substep: the cars' tyres, buoyancy,
  the fragments' air drag, rig forces. A model that integrates on its own (a boat, the helicopter) is *tracked*
  (`trackPose`, `trackedChange`) until its forces can be generators.
- **Contacts**: with the voxel world through each body's collider (`vehicleColliderOf`: what a kind meets), with
  each other through the one shared world, filtered by `GROUP / MASK`; impacts as events (`onImpact`).
- **Stepping**: one world per sim World (`sharedWorld`), stepped once a frame for every kind that joined it
  (`stepVehicles` in the frame, `stepAlone` outside one: a test).

### Stage 1: the football on the core (WP-RIGID1)

The audit showed debris, loose things and furniture already on the core, so the first user moved is the closest
free body not on it: FEAT-258's football (sim/groundProps.js). Its rig (`ground-props.rig.json`, football) has a
`core`: a sphere of its radius (`prop.radius`), a thin shell's inertia (k 2/3), rubber, no damping (no air drag,
as before). Its body is one of the shared world's (kind `prop`: it meets debris, cars and loose things), on the grid
as the vehicles see it (grass, leaves and snow passed through: its ground is the floor under them, as before). A
kick or a dribble sets its velocity and its roll (ω = (up × v)/r, so it leaves the foot rolling); gravity, the
voxels' contacts and its surface's rolling resistance do the rest. The surface's resistance is the old model's (the
contact image's `rollingResistance`, more in snow by its depth), scaled for the core's rolling torque (rr·r·N slows a
ball of inertia k·m·r² by rr·g/(1 + k): rr = crr·(1 + k)). The rest speed (`prop.rest`) stops it as before; higher
than `prop.airborne` over its ground it is in the air (no trace). Its body is not saved with the prop (made again).
`ball.physics = 'legacy'` (or `GROUND_PROPS_PHYSICS=legacy`) keeps the old point model, to compare.

The same behaviour, measured (test/rigidCore.test.js, legacy against core): rolling on soil at 4 m/s, mud at 9 m/s and
fresh snow at 9 m/s, the distance within 0.5 % and the stopping time within a frame; a lofted kick lands at the same
place and peaks as high (the flight is the same parabola); off a brick wall it comes back in both. What changed on
purpose: its bounces are the materials' (rubber's restitution mixed with the ground's, √(e·e): about 0.26 on soil,
0.58 on concrete) instead of a fixed 0.55, and it now meets other bodies. Deterministic (the same run twice is
identical). No golden changed (the football is in no golden scene).

### The football as a soft body (WP-BALL)

The user (2026-12-25): "shell yes, but also soft body (the ball deforms)". The ball keeps the hollow shell's rigid
physics of stage 1 (its mass, a thin shell's inertia, its rolling and its rolling resistance on the core); on top of it
its shell squashes where it bears and springs back (sim/softBall.js; its numbers in
[src/files/rules/softBall.json](../../../src/files/rules/softBall.json)). A cheap equivalent of a pressure soft body: one
patch per contact, not a mesh of particles.

- **The patch.** The shell flattened on a plane d in from its round (the patch's radius a, a² = 2·R·d − d²) bears its
  inner pressure over the patch and the shell's own stiffness: F(d) = p·π·(2·R·d − d²) + ks·d. At 0.85 bar (`shell.pressure`;
  a match ball 0.6 to 1.1) and 8 kN/m (`shell.stiffness`) that is ~67 kN/m at a small squash.
- **A hit** (a bounce, a wall, another body, a kick): the patch a spring F(d) and a damper c·d' (`shell.damping`, 22 N·s/m)
  against the ball's mass from its closing speed, until the contact would pull (`impactSquash`). A drop from 2 m squashes it
  ~1.5 cm in a contact of ~8 ms; a hard kick (16 m/s) ~2 cm (at most `patch.max`). What is left of its speed is its
  restitution: the energy it loses is the damper's work (and the little squash it rings out after), ~1/3 of it.
  On the core the hits are read from the body's velocity: what its contacts changed in a step (gravity's taken off)
  against how fast it closed that way (slower than `patch.impactMin`: resting on it). A kick is a hit on its back at its
  speed off the foot over 1 + e.
- **Its bounce agrees.** Its body's restitution is the same model's at `patch.restitutionAt` (~0.82: ~2/3 of the energy
  kept, FIFA's rebound test from 2 m 1.20 to 1.65 m), mixed with the ground's as every contact (√(e·e): on concrete it
  bounces to ~40 % of its drop, on mud hardly). Less pressure: it squashes deeper and bounces less.
- **A foot.** A man (or you) standing still with the ball at his feet (`foot.reach`, `foot.still`) rests a foot on its top:
  `foot.load` (150 N) squashes its top ~2.3 mm (where F(d) = the load: `staticSquash`) and the ground's patch under it by the
  load and its weight, eased over `foot.ease`. It does not move the ball.
- **Spring-back.** A hit's peak is held `ring.hold` (35 ms: a contact of 8 ms is seen for a frame or two); then the
  shell, let go still a little squashed (the damper's share; at least `ring.least` of the peak), rings back to round: a
  damped wobble along the hit's axis (flattened, then a little stretched), at `ring.hz` with `ring.zeta`. A real shell
  rings at ~100 Hz and more, faster than a frame: it is drawn slowed so the wobble is seen. Round again ~0.24 s after
  a hit (under 5 % of its peak).
- **Drawn deformed.** render/groundProps.js moves the ball's own mesh (its object props/ball, no new material): each
  point by `deformPoint` (what is past a patch's plane onto it, its sides out by `patch.bulge` × d, the ring an ellipsoid
  along the hit), the patches' axes turned into the rolled ball's; its middle lowered by its patch on the ground. Its
  geometry is its own copy; nothing is done while it is round.

Its state (the last hit, the foot's load) is on the prop but not saved (made again). The legacy point model squashes
it too (its bounces and walls), its bounce still `prop.bounce`. Tested in test/softBall.test.js: the squash of a drop
(and the core's dropped ball squashed as much), the spring-back time, the energy kept on a bounce (and the damper's work),
a foot's load, a kick and the drawing.

### The next stages

| Stage | What | Size |
|---|---|---|
| 2 | The crate and the cart of FEAT-258 as core bodies (the crate a box pushed by a force from the pusher's feet, limited by his strength; the cart a body on two wheel contacts with its shafts a joint to a kinematic hitch); the ground-trace scenes reading them | M |
| 3 | Ragdolls into the shared world: sim/bodyRagdoll.js's three worlds become groups in `sharedWorld` (a flung man meets debris, cars, loose things); its 1/30 s step at the shared 1/120; the far point body (sim/thrown.js) kept as the LOD | M |
| 4 | The own-model vehicles onto the core as cars are (forces in a generator, the chassis a body): the SUV (its corners as SpringJoints, physics/suspension.js has them), bikes (the lean a torque, not a set angle), tanks (tracks as contact rows) | L |
| 5 | Boats off tracking (ENG-17, ENG-135): stepBody's cell Archimedes and stepDrift's water forces as force generators on the hull body (`HullBuoyancy` exists, unused), one integrator per boat; then the frigate's and the submarine's hullDynamics / subDynamics as coefficient sets on the same hull body (ENG-135, ENG-134's hulls as bodies) | L + L |
| 6 | Aircraft (ENG-17): the helicopter by `RotorForce` (exists, unused) with its pilot model as the controls; the jets as bodies with lift, drag and thrust as forces | L |
| 7 | The catapult's arm and the water works' gate and wheels as hinge-jointed bodies | S |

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
