# Fire, air and materials

How the physics of fire works: materials, heat, burning, the air grid and its pressure solve, gas, and the limits of the model.

## How the physics works

The world is a regular voxel grid (`World`, `src/sim/world.js`). A coarser air grid with
2×2×2 voxels per cell sits on top of it. Each step (`Simulation.step`, `src/sim/simulation.js`):

1. **Heat transfer in solids.** Conduction between touching voxels uses the harmonic mean
   conductivity. Exposed faces exchange heat with the gas in front of them: natural
   convection, plus wind, plus flame contact at about 1100 °C (a gas burner's premixed flame,
   as under the metal bars, at about 1500 °C). Radiation goes both ways:
   hot surfaces emit εσ(T⁴−T∞⁴), and flames and embers feed a blurred, inverse-square
   calibrated radiation field. Absorption can never exceed emission, and irradiance is
   capped at flame black-body level. The blurred field reaches about a metre; further out
   (`src/sim/farRadiation.js`) a big fire's radiant power is gathered into ~1 m blocks and
   every surface that can see a block takes P cosθ / (4π d²) from it: the line to it is
   marched through the air grid (walls and unbroken window panes shade it) and only faces
   turned towards the fire take it in. This is how a burning car sets the house next to it
   alight: its windows crack and fall out, the curtains behind them catch, the fascia, gutter,
   wooden frames and doors char and burn; and it warms and dries a tree a few metres off.
2. **Two-node voxels.** Bulk materials have a few-millimetre **skin** that exchanges heat
   with the gas and radiation, coupled to the **core** that conducts to neighbours. Both
   are solved together implicitly, which is unconditionally stable. This is what makes
   thick logs and walls ignite at their surface in tens of seconds, as real ones do,
   instead of having to heat a whole 5–15 cm voxel. Fine fuels (grass, leaves, needles,
   kindling) are single node.
3. **Moisture.** Water must boil off (latent heat) before a surface passes 100 °C; only the
   skin's water has to go before it can ignite. Dead fuels exchange moisture with the
   air humidity, and rain wets the topmost surfaces. A roof, a car body or any solid surface
   sheds the rain; foliage, grass and loose fuel let part of it through. So it does not rain
   inside a house. Evaporated water becomes **steam**.
4. **Melting and solidifying** with latent heat (wax, plastics, aluminium, glass, steel).
   Molten voxels flow down and spread, convect heat, and solidify again (wax drips).
   Thermoplastics melt at the surface first, then pyrolyse and burn.
5. **Combustion.** Ignition happens when the surface reaches the piloted ignition
   temperature with oxygen (an exposed face) and is dry enough. Burning releases the heat
   of combustion:
   - part keeps the surface hot,
   - about 30% is radiated,
   - the rest heats the gas, and the burning gas is carried by the flow as **flames**.

   Bulk fuels burn per exposed area (kg/m²·s), slower when wetter than the moisture their rate was
   measured at (`moistureDamping`: the water in what burns is heated and boiled off with it, from the
   surface's heat); fine fuels burn out in a residence time.
   Before ignition, hot material **smoulders** and gives off light-coloured smoke. Wood
   chars into glowing **charcoal embers** that burn slowly and leave **ash**, which
   settles like sand. Glass cracks from thermal shock (from about 150 °C at its surface), and a
   pane in a hot layer (above about 280 °C) falls out as a whole, venting the room. A wick draws molten
   wax and burns it like a candle.
6. **Air.** Velocity comes from buoyancy (√(gΔT/T)-like), wind with a height profile,
   plume entrainment and some turbulence. Solids block the flow and ceilings trap hot gas.
   Temperature, smoke (mass plus colour), steam and burning gas are advected
   semi-Lagrangian and mixed. Heat exchange with the solids is implicit.
   - The wind blows in the open. Under a roof only a little of it gets through, and in a
     closed room none; indoors the air moves with the fire, and with what comes in through
     doors and windows.
   - A flame draws its oxygen from all the air cells around it, not from one, and the
     flames and hot gas stir fresh air in about a hundred times faster than still air mixes.
7. **Fumes and weather.**
   - Smoke yield and colour depend on the material: rubber and plastics make black soot,
     grass and leaves make light grey smoke.
   - Fumes rise with the gas temperature relative to the ambient air.
   - Rain washes smoke out and cools; fog creates an inversion that caps the plume so
     smoke spreads sideways.
   - Steam is only visible where the vapour has cooled and condensed, and lingers longer
     in humid air and fog.
   - Smoke opacity follows Beer–Lambert with soot's mass extinction coefficient.
8. **Suppression.** Rain falls down every column. Each surface intercepts part of it and
   porous fuels let some through, and drops falling through hot gas evaporate, cooling the
   plume and damping the flames. Water on a surface first boils off (cooling, steam), then
   soaks in. Burning slows in proportion to how close the water supply is to the
   **critical application rate** of about 4 g/m²·s, above which flaming is quenched.
   The extinguisher agents act through different mechanisms:
   - *Water* cools, wets and quenches.
   - *Foam* is mostly water but also forms a blanket that smothers the surface and shields
     it from heat; the blanket slowly breaks down, faster when hot.
   - *CO2* displaces oxygen in the gas: about 35 % by volume stops flaming.
   - *Dry powder* interrupts the flame chemistry: very effective per kg, and it leaves a
     thin coating.

   CO2 and powder are carried by the air flow, so wind blows them away.
9. **Pressure vessels** (`src/sim/vessels.js`): fuel tanks and gas cylinders.
   - The vapour pressure follows the liquid temperature (Clausius–Clapeyron), plus the
     heated gas in the ullage.
   - Expanding liquid can fill the vessel completely (hydraulic overfill), after which the
     pressure rises by about 5 bar per K.
   - The shell weakens with temperature: steel loses most of its strength between 300 and
     700 °C, plastics soften towards their melting point.
   - The liquid cools the wall it wets: the heat the flames put into the lower shell goes
     straight into the liquid. The wall above the liquid has only vapour behind it, gets
     red hot and loses its strength.
   - A working relief valve vents burning vapour as a jet flame; boiling cools the liquid.
   - Gas (LPG) cylinders are simulated as the real cylinder, whatever the voxel size (an 11 kg
     cylinder is one voxel on the flight deck, a few voxels of liquid at 8 cm): its mass, volume,
     radius, height and wall thickness. The heat the flames put into its shell voxels is the flux
     on the wall (where it has no voxels of its own, the air and flames round it); the wetted wall
     passes it to the boiling liquid, the dry wall above the liquid heats up. Propane: ≈ 8 bar at
     20 °C, 17 at 50, 26 at 70; the liquid swells as it warms (an 80 % fill is liquid-full near
     65 °C). The relief valve pops at 17.5 bar and reseats at 90 % of it; its vapour burns as a jet
     flame (≈ 0.12·Q^0.4 m long), the level falls as it vents, drying out more wall. It bursts
     when the pressure exceeds what the hot wall still holds (the BLEVE of a cylinder engulfed in
     flames, a minute or two even with a working valve) or once a blocked cylinder is full of
     liquid (hydraulic); at the edge of a fire a working valve jet-fires for minutes. The burst:
     a fireball of the flashing liquid and its spray, a blast (energy from the expanding vapour,
     overpressure by Hopkinson scaling), fragments, the top rocketing off (with rigid bodies on:
     the cylinder's steel as a few tumbling, hot pieces, the valve end thrust by the liquid
     flashing out of it: "Rigid-body physics", Fragments). A hole in the shell
     makes a burning jet until it is empty. Click a cylinder (Inspect) for its pressure, liquid and
     wall temperatures, fill, relief valve, jet flame, and why it did or did not burst. There are
     racks of them below deck in the carrier (in the store room off the passageway whose gas line
     bursts) and at the military base (by the fuel drums, at the barracks' kitchen end).
   - A shell that melts or burns through, or fails below 1.5 bar, splits and leaks into a
     pool fire. This is what car fuel tanks do.
   - Above that pressure the vessel **bursts**: a blast throws the shell and light nearby
     parts as tumbling, burning debris that lands and keeps burning, windows break, and the
     flashing liquid becomes a fireball sized by the standard correlations (D ≈ 5.8 m^⅓,
     t ≈ 0.45 m^⅓).
10. **Building materials breaking down.**
    - Thin steel profiles buckle at about 550 °C, mineral-fibre ceiling tiles drop when
      their binder burns out (about 400 °C), and calcined plasterboard crumbles at about
      650 °C.
    - Ceiling tiles are separate panels: each rests on the grid, not on its neighbours,
      so single tiles drop and whole sections fall when hangers fail.
    - Paint discolours, blisters (and smokes), then peels off in flakes.
    - Damp concrete spalls when heated quickly.
    - Gas pipe joints give way when heated, and pipes burst in a blast, each time
      releasing a burning gas jet.
11. **Branches breaking.** Each tree species has its own wood. Charred willow branches snap
    early and drop, burning; pine branches break later; oak limbs mostly burn in place.
    Everything beyond a break falls with it.
12. **Smoke filling enclosed spaces.** Walls and slabs one voxel thick block the air grid
    exactly at the faces they close, so smoke stays inside buildings. Under a ceiling, hot
    gas spreads sideways as a ceiling jet. The layer deepens as the fire keeps adding gas,
    and gas only rises if it is hotter than the gas above it.
13. **Oxygen.** The air carries an oxygen fraction. Burning consumes about 1 kg of oxygen per
    13.1 MJ released (Thornton's rule), and flames weaken as oxygen falls, dying out below about
    15 % by volume, while embers can still smoulder. Air cells are grouped into connected spaces
    through their open faces. A closed space keeps an exact oxygen budget, so a fire in a sealed
    room starves; opening a door or breaking a window feeds it again. CO2 works by displacing
    the oxygen, and *Remove oxygen* floods a room with inert gas. (The spaces are labelled
    again whenever a face opens or closes past a quarter, every step a fire burns: by one
    union-find pass over the grid, numbered as a flood fill from each space's first cell would
    number them, sim/oxygen.js `labelSpaces`.)
14. **Water.**
    - Water that surfaces cannot absorb runs off into shallow puddles. These spread over flat
      floors, soak what stands in them and turn into water voxels once deep enough. Water
      voxels flow, fill low spaces, soak what they touch and boil off as steam.
    - Sprinkler bulbs heat with the gas around them (RTI about 50 (m·s)^½) and burst at
      68 °C. Each head then sprays about 60 l/min.
    - Cold water on hot brittle walls cracks them (thermal shock), and soaked plasterboard
      and ceiling tiles go soft and fall.
    - At sea, any missing hull plating below the waterline lets the sea in: Cd·A·√(2 g Δh)
      (Torricelli), Δh being the height of the sea above the water already inside. The water
      goes where the sea pushes it, into the lowest free space connected to the hole (through
      open doors, not closed ones), so a compartment fills from the bottom up, quickly at
      first and slower as the levels meet, up to the waterline. A sealed space floods only
      until its trapped air is squeezed to the sea pressure (Boyle). This holds for every ship
      at sea: the ship section, and the carrier's deck below the flight deck, which lies under
      the waterline. On the ship section the fuel line bursts against the hull as a vapour
      explosion that tears the plating open.
    - **Water pipes** (the hallway's copper pipe, the ships' sea-water mains) burst in a
      blast or when the fire heats a joint. They pour water out (4 to 20 l/s) that runs down,
      wets what is under it and collects on the floor.
15. **Structure.** A flood fill from the ground finds parts that are no longer supported
   (a burnt-through trunk, a roof whose beams are gone), and they fall.

Calibration targets used during development (`npm run headless`):

| Case | Target | Simulated |
|---|---|---|
| Candle flame | ~60–100 W | ~25 W while the wax is solid, ~70–100 W with a melt pool |
| Campfire, 8 logs | 20–60 kW, logs catch from kindling in a few minutes | ~15–60 kW |
| Grass fire, 2 m/s wind | ~0.1–0.3 m/s spread | ~0.08 m/s from a point ignition, accelerating |
| Car fire | engine fire into the cabin in 3–10 min, 2–4 MW at its height, spreads to nearby buildings | ~0.2 MW in the engine bay, in the cabin after ~4 min, 2 MW at 6 min (a fuel-tank pool fire briefly more); the wooden house 2 m off catches ~7.5 min in (gutter, fascia, wall, shingles) at 10–25 kW/m² on its wall |
| Metal bars | copper spreads heat furthest, steel keeps a steep gradient | yes |
| Campfire in 50 mm/h rain | dies down, core keeps glowing | −55 % in 4 min, still dropping |
| 11 kg propane cylinder in a fire | relief valve opens around 17.5 bar; blocked valve: overfill and burst within minutes | vents at 17.5 bar after ~1.5 min; bursts at ~90 bar after ~2 min |
| Car fuel tank in a car fire | thin tank fails and leaks; explosions are very rare | splits, pool fire to ~10 MW |

### Wind through doorways: the pressure solve (sim/airPressure.js); candles in a draught (sim/flameWind.js)

By default the wind indoors is a flat share of the wind outside (`windShelter`: 1 under the open
sky, 0.12 under any roof, 0 in a closed room). A scene can ask for wind that keeps its mass
instead (`world.airPressure: true`; the temple's place in the Fantasy world does: the **Temple** on the mountain east
of the forest, a gravel path winding up to it from the forest's east edge; its old link opens it there):

- The weather's wind is laid on the cells under the open sky (with its height profile) and comes
  into the domain through its open sides and top. A pressure solve (u = u_laid − ∇φ, ∇·u = 0,
  the faces' open fractions as the weights) takes out what does not keep its mass. So the wind
  goes round a building and over its roof; a closed room has none; a room with openings on one
  side has hardly any; a door on the windward side and an opening on the leeward one give a
  draught straight through. When the wind turns, the draught reverses.
- The solve is linear in the wind, so it is done once for a unit wind along x and once along z.
  Every step the field is windX · U_x + windZ · U_z, so gusts and veering cost a blend, not a solve.
- The solve uses conjugate gradients preconditioned by a geometric multigrid V-cycle
  (piecewise-constant aggregation). It runs again only when the geometry changes (a door, a
  wall burnt through: `world.regionHash`), two iterations a step. The air keeps the last
  converged field until the new one has converged, then follows it over ~0.6 s, so a door flung
  open gives a gust that settles. At load it is solved to the end. The temple's 231 000 air
  cells take ~20 iterations, ~90 ms each, on the CPU. It runs on the CPU only for now: a scene
  with it does not use the GPU air solver.

**Candles and torches in the wind** (`sim/flameWind.js`):
- A small open flame stays lit while the air past it is slower than it can hold against: a
  candle ~1 m/s, a guarded one ~3.2 m/s, a wall torch ~12 m/s.
- The air is read at the wick (`sim/airAt.js`: trilinear between the air cells' centres) and
  followed over ~0.25 s. Between 80 % and 100 % of its limit a gust may take it.
- Blown out: `ht.on = false`, `ht.out = 'wind'`, a `flameOut` event (its detail patch puts its
  own flame out too), and a wisp of smoke. The drawn flame leans downwind, shortens and
  flickers the nearer it is to going out (`ht.wind`, render/torches.js).
- In the walk-through **E** by a candle blows it out. Held in the fire torch's flame (tool 2), a
  candle or torch that is out lights again (`relight`).
- **Arrows and rounds** meet candles and wall torches, though these have no voxels of their own
  (`sim/candleHits.js`).
  - A hit knocks it off its holder: it falls to what is under it and lies there, drawn on its side.
    Its flame mostly goes out. If it stays lit it sets what it lands on alight, if that burns (an
    altar cloth).
  - An arrow that hits one is spent and drops.
  - A fire arrow passing close to a candle that is out lights it.

**Spider webs** (model `spiderWeb`, editor group *Furniture & props*; `sim/webs.js`,
`render/webs.js`):
- An orb web (radials and a capture spiral) or a cobweb tangle. It has no voxels: put it on its
  own anywhere, or as a child of any object (a house, a chair, a temple).
- It hangs from what is round it. Rays in its plane find its anchors in the voxels (a corner, a
  doorframe, between a column and a wall). With fewer than three, or none from above and both
  sides, there is nothing to hang it from and it is not drawn.
- It sways in the air at its hub (`sim/airAt.js`, so a draught through a door or a fan moves it
  too). The sway is a damped oscillator pushed mostly by the air through its plane, capped at a
  third of its radius.
- Dew beads on it in damp air (fog, rain, near the dew point, a dewy morning) and dries in warm
  dry air. It weighs the web down and makes it swing slower.
- It is gone in hot gas (over 120 °C) and tears when you or anyone walks through it (sim/undergrowth.js), or your
  hand brushes it (Shift+K, wiping dust): the half pushed is broken off, the strands left on its anchors hang lower and
  loose, swing further in the air and are drawn for 90 s, fading (`tornAt`, `tornDir`; render/webs.js `TORN_S`).
  A breath or any jet of air (sim/dustLayer.js `gustDust`) sways the webs in it.
- It is drawn only close up: it fades in between 15 and 10 m (further for a bigger one, × radius /
  0.35), the nearest 48. The threads are ribbons ~1.5 px wide on the screen, their edges smoothed in
  the shader, translucent and silky (a fibre's highlight where a thread lies across the half-way
  vector to the sun, a glow looking into the light through it); the dew beads are glassy spheres
  with a twinkling glint each (brightest backlit: a dewy morning's sparkle); a spider at the hub of
  some. All the webs in reach are one batch: 4 draw calls at most, rebuilt only when the set in
  reach (or the dew on one) changes, each web's sway a uniform.
- Woods hang their own in their trees (models/vegetation.js `webs`: see
  [The forest floor](world/terrain-and-vegetation.md#the-forest-floor)).

### Tear gas and smoke grenades (sim/gas.js)

- **The gas spreads gradually.** A canister (thrown by you or a soldier) pops after its fuse
  and burns for 30 s, putting out ~2.5 g/s of CS. The cloud is seen by the white smoke it burns
  off. The agent is a field of its own (`world.gas`), made the first time one goes off.
  - It is carried by the air's velocity, so the weather's wind, a fan's jet and the draught
    through a doorway (with the pressure solve) push it.
  - It settles a little (heavier than air), mixes through open faces only (a closed door holds it,
    an open one lets it out) and breaks down over ~15 min.
  - A closed room keeps exactly what is in it, as the oxygen model keeps its inventory.
  - While there is gas the air runs on the CPU.
- A **smoke grenade** puts a dense smoke into the `smoke` field (coloured, 50 s). It hides
  what is behind it from everyone (sight through the voxels counts it) and hurts no one.
- **Breathing it** (every man, and you): a dose in mg·min/m³ at his face unless his mask is on.
  Out of it, it wears off over a couple of minutes.
  - Past ~2: his eyes stream and he coughs (heard, so it gives him away), aims worse and notices
    slower (`m.gasK`).
  - Past ~8: he is out of the fight (stunned) and paths keep him out of the cloud.
- **Masks**: a man with one in his kit pulls it on (a few seconds) as soon as he smells it;
  masked, the gas does nothing to him. Even those few seconds in a dense cloud are enough to
  put him down.
- **Squads** (the squad model's *Gas*: masks, or masks and a tear-gas grenade each):
  - In a room breach a man with tear gas throws it in instead of the flashbang. The team masks
    up first and goes in once it has filled the room.
  - A threat that has dug in (not moved for 8 s) gets tear gas thrown on it ("Gas, gas, gas!").
  - A man down under too much fire to reach gets screened with smoke (`host.smoke`).
- **You**: **3** again picks the next grenade (frag, tear gas, smoke). Without your mask (**M**)
  your eyes stream (the view fogs), you cough, and the HUD tells you to mask up.

### How a model reaches the simulation

The simulation knows no meshes: everything it burns, breaks, melts or blows away is a voxel of a material.

- **The two grids.** The world is a voxel grid (`World`, sim/world.js) of cell `h` (5–25 cm by scene). Each voxel
  has a material id (sim/materials.js `MAT`: its density, heat capacity, conduction, ignition and pyrolysis, moisture,
  whether it is a dead or a fine fuel), a temperature (skin and core), its moisture, char and flags. The air grid on
  top of it is coarser (2×2×2 voxels a cell): gas temperature, oxygen, smoke, steam, velocity and pressure. Heat,
  flame and smoke pass between them at a voxel's exposed faces (above).
- **The voxelizer** (models/voxelizer.js) turns a scene's objects into voxels: each model (models/*.js, `MODELS`)
  builds primitive shapes (`prims`: box, cylinder, capsule, sphere, cone, gable, prism, custom …), each with a
  material, a mode (set, fill, carve, replace) and a fill (a density share: foliage is a sparse fill of `leaves`).
  `placeObject` moves, turns and scales them into the world and sets every voxel whose centre is inside.
- **A library object** (📦 Objects, public/library/objects/<id>/, public/library/models/imported.json) reaches the grid by its entry's
  `collision.mode`:
  - `voxels` (every object of the library today): the entry's `shape` keeps its own cells (`shape.cell`, often 5 or
    25 cm; `shape.cells` run-length coded), each cell the number of the part it belongs to. A part's material
    (`parts[i].material`) is the sim material of its cells: a chair's oak seat burns, its steel legs do not. Cells as
    big as the world's voxels or bigger: each voxel takes the cell it is in. Finer: a voxel takes the part with the
    most cells in it, so a thin leg or rail still makes its voxel.
  - `hull`: its convex hull filled, of the material most of it is; `box`: its box filled, the same.
  Its weight (`kg`) spreads over its voxels as their density.
- **Per-part materials.** A part may be any of objects/partMaterials.js `PART_MATERIAL_NAMES` (the 📦 Objects
  editor's list, objects/modelLibrary.js `PART_MATERIALS`): the solids (wood, oak, pine, steel, glass, brick, plaster,
  concrete, stone, ceramic, fabrics, plastics, skin, bone …), the plants and fine fuels (bark, willow, deadWood,
  twigs, leaves, needles, grass, seaweed, kelp, seagrass, beeswax, pages, books) and the roofs' and walls' (shingles,
  tiles, ashlar, marble). A tree's foliage must be `leaves` or `needles` (single-node fine fuel, 7–9 times the surface
  of solid wood a volume, live moisture) and its trunk `bark`: as `wood` it would burn like a plank. The bake of a
  code model (objects/primsObject.js `partMaterial`) keeps its prims' sim materials; `guessMaterial` guesses a new
  import's parts from their names (leaf, needle, grass, bark, shingle, roof tile …) and colours.
  `node scripts/codeObjects.mjs --check` flags any part named leaf, needle, grass, foliage, flower, moss or fur that
  is wood, oak, pine, skin, plastic or a stone (stone, ashlar, marble, brick, concrete, ceramic, tiles) (objects/fileCheck.js `checkPartMaterials`).
- **Drawn over hidden voxels.** An object's voxels are marked hidden (`F_HIDDEN`): the world surface does not draw
  them. Its mesh is drawn over them (render/statue.js for a library object or a scan; render/objectFiles.js and the
  renderers that read files, render/fileModels.js), and follows what happens to them: a voxel burnt away, blown off or
  melted takes its piece of the mesh with it, char and glow darken and light it.
- **Buildings from their files.** The garage, the greenhouse, the tiled shed and the veranda are library objects
  (buildings/garage, buildings/greenhouse, buildings/tiled-shed, buildings/veranda) whose parts are each a closed mesh of one
  material: models/buildingFile.js reads them, models/meshVoxels.js fills each part's voxels from its mesh at the
  world's voxel size (a voxel is the part's whose middle is inside it; a face on a voxel's middle: the near face takes
  it, the far face not, so a 20 cm wall on a 10 cm grid is two voxels wherever it stands). A part thinner than a voxel
  (a 1.2 mm steel door, a 4 mm pane, a 2 cm board) still makes the line of voxels it lies in, at the share of the
  voxel it fills; each part's shares are scaled so that its weight is its mesh's volume times its density (a sheet
  at a slant, a roof's tiles, is not counted twice in the voxels it crosses). Where layers share a voxel a covering
  (`cover`: tiles, shingles) has it, else the part that fills more, its density the layers' weights together over its
  own material's (the boards under the tiles weigh in the tiles' voxel: the roof weighs what it is, its boards'
  wood is not fuel of its own there; the rafters under them are). Part tags: `anchored`, `cover`, `vary:<x>`,
  `finish:<name>`, `door:<name>` (a door of the world: it opens, shuts, burns through).
  Its layout is its rig layout (FEAT-206 R3, src/rig/rigLayout.js; the entry's `layout`: frames, points, spaces,
  parts): a piece stored once (a timber: buildings/parts/timber; a pane, a window frame's member, a curtain, a door
  leaf: buildings/parts/pane, frame-wood, frame-upvc, frame-aluminium, curtain, door-leaf) is placed by its `parts`
  (`{ object, into, frame, at, rot (°), scale, repeat, mirror, tags }`: a house's windows one entry a wall, repeated
  along it and up its storeys; its rafters one entry, repeated along the roof and mirrored to the other slope), its
  part joined to the building's part `into` names. A part may lay in a code model (`{ model: 'livingRoom' | 'bedroom'
  | 'bed', room }`: the furniture, until furniture files exist). Its named points are the layout's `points`: where
  its fire starts (`ignite`: { at, radius, power, materials }, read by models/buildingFile.js buildingIgnite), its
  doors; its floor plan its `spaces` of type `room`. The tiled shed's older table (an array, its turns in radians)
  is read as parts. Their voxels are the world's, drawn from the grid as below.
- **The house generator** (PLAN3 HI; option c of code-to-files.md): models/house.js builds nothing. A house is a file
  (public/library/objects/buildings/houses/<name>/) written by world/gen/building/houseGenerator.js from its 18 parameters (size,
  storeys, walls, roof, eaves, gutter, windows and their frames, furnished, curtains, doors, chimney): its slab, walls
  round their openings, gable walls, floors of boards on joists, stairs, attic boards, rafters, roof boards and
  covering, fascia and soffits, gutter and chimney, each one sim material at its real thickness (the walls of the
  wall's thickness, a 15 cm slab, 2.2 cm boards, 5 × 15 cm joists and rafters, the covering's real thickness, 6 mm
  panes). A scene's house names its file (`{ type: 'house', params: { file } }`); the editor's House panel shows the
  parameters (read from the file's entry, `generator.params`) and a change writes the file of the new ones (its id
  their hash: buildings/houses/house-<hash>; the dev server's /__dev/objects) and the scene names it; the assistant's
  buildHouse (the generate group) does the same. The scenes' houses: tools/authoring/makeBuildingFiles.mjs SCENE_HOUSES.
- **Still drawn straight from the grid.** The terrain, and the buildings still built by code: models/cityBuilding.js, officeBlock.js, furnishedHouse.js, church.js, temple.js, smithy.js and the rest are voxel prims,
  not hidden; render/worldSurface.js meshes the grid itself (chunks of 16³
  voxels, re-meshed when one changes; render/mesher.js, its look by material: render/pbr.js). The library's
  buildings/house, buildings/brick-house and example-city-* files are bakes of those models and no scene places them yet.
  Turning these into files of parts that the voxelizer fills by material is package V of
  [code-to-files.md](../plans/history/code-to-files.md#engine-gaps).

### Limitations

This is a real-time, approximate model, not a CFD fire code like FDS. The air flow is not
pressure-projected, so the exchange through a doorway or a broken window is too weak: a room
fire becomes short of oxygen sooner than a real one, and a house fire with the door open
levels off at a few hundred kW where a real one would reach a few MW. Radiation close in is a blurred field without real shadowing, corrected by a
view factor; further out it comes from a few point sources, shaded along one line each. A voxel stands for its material, so geometry finer than the voxel size is
represented through effective density and surface factors. Results are qualitatively
right and of the right order of magnitude, but should not be used for engineering.


Known limits of what is built on it (moved from docs/TODO.md on 2026-11-28):

- ~~Wet wood burns too well: the burn rate has no moisture term~~ (PLAN3 DI: a bulk fuel wetter than
  its tables' moisture burns × (1 + 1.44 m0) / (1 + 1.44 mo), `moistureDamping`: its heat of
  gasification and its water's; the water in what burns boils off with the surface's heat). Still: the
  two-node model has no drying front into the wood, so a wet boat's lit skin spreads nearly as a dry
  one's: test/vehicleBody.test.js's wet-boat check (wet < 0.3 × dry burning) fails, on the base too
  (0.50; with the term 0.48 burning, 0.33 of the heat); a boat's 'wet' seal looks for liquid only within a cell or two at a restamp; cars carry no loose contents.
- Furniture fire (sim/furniture.js, PLAN3 AR): in the furnished house's big open living room no
  hot layer forms (~65 °C under the ceiling with the sofa at ~1.4 MW: the air model mixes the room
  top to bottom), so the spread there is by the flames' radiation alone and there is no flashover;
  in a closed room the layer does form (~600 °C).
