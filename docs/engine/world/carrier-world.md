# The carrier's world

The scene `carrier` (public/examples/scenes/carrier/) is a world of places ([places and zones](places-and-zones.md))
in one sea: the aircraft carrier and its decks, the island with its catacombs, the lake house and its neighbours, the
camp island, the spaceship in orbit. This page describes what is in it. The drone operations desk on its own is at
the end.

## The lake house and its neighbours

Places of the group `lake`, each a zone of its own voxel size laid out by its `origin`:

| Place | Origin | Size | Voxels | Time |
|---|---|---|---|---|
| Lake house: tea on the veranda (the lake island) | 240, 1.8, 150 | 22 × 19 × 7 m | 10 cm | 1× |
| Washing line & barbecue (the lawn east of the island, across ~1 m of water) | 263, 3, 159 | 7 × 5 × 3 m | 5 cm | 15× |
| Meadow: grass fire (on the shore south of the lake island) | 258, 2.85, 170.5 | 24 × 14 × 9 m | 20 cm | 3× |
| Car fire by a house (the street, east of the meadow) | 284, 2.9, 172 | 14 × 11 × 8 m | 15 cm | 10× |
| Garden on a dry day (the street, east of the garden) | 272, 2.85, 150 | 22 × 18 × 9 m | 20 cm | 10× |
| Oak, willow & pine: grass fire (east of the meadow) | 283, 2.85, 185 | 22 × 12 × 11 m | 20 cm | 4× |

- **Weather**: the lake house and its garden share one weather (the garden's `weatherOf: 'lake'`): a mild early-autumn
  afternoon (19 °C, 45 % humidity, 2.5 m/s, the lake open), so the wash can dry and catch and the tea still steams;
  Weather › Presets › Cold snap (or `?scenario=winterTea`) freezes the lake over. The meadow has a hot, dry, windy
  spell (28 °C, 25 %, 4 m/s). The car fire: 15 °C, 1.5 m/s of wind from the car onto the house; the dry garden
  25 °C, 30 %, 2 m/s.
- **Oak, willow & pine**: 30 °C, 25 %, 3 m/s towards +x, lit on its west edge: the pine goes up in a crown fire, the
  willow drops burning branches, the oak's limbs burn where they are (each tree an object of its kind:
  [models](models.md#models-and-their-parameters)).

### Laundry on the line

The *Washing line & barbecue* place (library/models/clothesline.json, render/laundry.js; also the scene `laundry`): a sheet folded
over the line, towels, polyester shirts, jeans, a pillowcase, socks, nearly dry after a few hours. Cotton holds a lot
of water and dries in the sun and the wind (a dead fuel's moisture, about half an hour from the machine; it will not
burn while wet: the model's Water setting). Sparks from the barbecue land at the foot of the sheet for 20 s; it
catches ~30 s in once dry enough, and nine tenths of the wash are gone ~95 s in (at the place's 15× time). The fire
runs along the line; the shirts shrink, melt and drip before they burn; garments burnt through at the top fall; the
lawn scorches under them. The cloth is drawn as cloth (folds, weave, stripes, seams, pegs), swaying in the breeze, and
tied to its voxels: it chars, glows and burns through to holes.

**What the cloth is, and what Inspect shows of it** (sim/cloth.js, render/pick.js): every garment is real voxels,
boxes of cotton or polyester one voxel thick whose density factor makes them half a millimetre of cloth (thicker for
towels and jeans), the pegged top row anchored, all *hidden*. They carry the physics (water, heat, char, flames,
falling when the top burns through); the drawn cloth (up to ~0.2 m out of their plane at the hem) is their picture.
The pick (the same for every tool and the editor) raycasts the drawn cloth as it is drawn (sway, folds, holes), maps
the triangle hit to its voxel and that voxel to its garment. Inspect shows the garment as a whole: its cloth, size
and dry mass, water, mean / hottest / surface temperature, how much has burnt, the cloth left, whether it still hangs
from its pegs, its heat release, its voxels and air cells, and the clicked voxel's own state. The same pick finds the
other things drawn over hidden voxels by a mesh of their own: scanned statues, candelabra and props, trees (bark,
leaves) and grass blades.

## The carrier

**The flight deck** (`carrier`, library/models/carrier.json over carrierDeck.json, model files since FEAT-487; the place is an [object of objects](models.md#objects-of-objects))
is simulated over 210 × 48 m; a ship of ~250 m is drawn round it (render/hull.js: a flared hull narrowing to a raked
stem under a broad bow, red antifouling and a black boot-top, the angled landing deck overhanging to port, deck-edge
elevators, sponsons with catwalks and nets, the hull number). On deck: a deck park of 16 jets (two on the bow
catapults, two on the waist catapults, rows along both sides of the bow with their tails over the deck edge, and the
"corral" aft of the island), the angled deck's lines and its red-and-white foul line, four arresting wires, three
numbered helicopter spots aft to starboard, and the island (bridge, flight control, mast, radars). Every jet is voxels
(airframe, fuel tank, rockets): a fire or a blast on deck can spread from one to the next. Also in it: the flight of
four overhead, a tow tractor, gas bottles and drums.

**Below deck** (a place: corridors, mess, berthing, store room, the server room, guards) with the **lower decks** in
it (below the waterline: a ladder down from the corridor). The hatch next to the carrier's island leads below deck and
the ladder back up.

**The server room** has a raised floor full of cables, rows of racks, a suspended ceiling and a locked glass door. A
rack catches fire after 25 s (an electrical fault). Heat detectors under the ceiling (the hottest gas within 3 m
counts) release the **inert-gas system** at 57 °C. This floods the room down to ~3 % oxygen and puts the fire out,
but only if the door is shut. With the door open (or the glass broken) the gas escapes and the fire keeps burning.

Put the carrier into any world from *+ Add › Places › Aircraft carrier*: it comes with all of it, its places named
apart from any already there (`below2`, …, its hatch and ladders pointing at them).

## The island and the catacombs

- **Getting there**: the boat ladder at the carrier's stern takes you to the island's pier, the boat there takes you
  back; the stone hut at the island's north shore has stairs down into the catacombs; the spaceship is reached only by
  flying (and docking). Flying, you see the zone under the jet in full and the others as stand-ins; crossing into the
  island's area makes it the zone that is simulated.
- **The island** (tools/authoring/lands/island.js) is a height field: sandy shores, grassy slopes, two hills with rocky tops, a
  canal from the hills to the sea, a pond on a terrace on the hillside, a plateau with a house and a campfire with dry
  grass around it, a waterfall and its river. Only the top layers are voxels, which keeps it cheap. Objects can be put
  on any surface with `"y": "auto"`.
- **The catacombs** (the scene `catacombs` is the same place) belong to the island: the stairs down are in the north
  arm of the church (the crypt), built only when you first go down. Off their east passage lies an **underground
  church** (library/models/cryptChapel.json): benches, an altar under a cross with burning candles on it (drawn, each a small
  flame that lights the vault), tall candles on stands either side. The skulls in the ossuary walls are a real skull
  model (CC0, Khronos glTF samples) reduced to 3,000 triangles (render/models/skull.bin).
- **The campfire** burns on an islet out on the reef (a second boat at the island's pier): a log-cabin fire lit from
  the kindling in a stone ring on dry grass, its logs charring into embers, then ash.
- **The boats** at the piers are rowing boats (vehicles/boat/rowBoat.js) afloat on the sea: walk up to one and press E
  (Shift+E: row it yourself).

### Scanned objects that burn and break

public/library/models/statue.json, library/models/candelabra.json, public/library/models/scannedProp.json, render/statue.js: photo-scanned models (CC0, Poly
Haven) are simulated as voxels of their material filling their shape, hidden, and the scan is drawn over them with
every triangle tied to its nearest voxel. A part blown off flies, tumbles and lies as that piece of it; the rest stands
or falls; it blackens with soot and glows where hot, and molten (brass) it is gone. In the underground church: a gothic
statue (sandstone: a grenade within a metre wrecks it, at 1.5 m it chips) and brass candelabra on the altar (each
candlestick a column of brass voxels; their candles' flames go out when their part is gone), a brass vase on the altar
and a tall gothic chair in the apse; in the garden a painted bench and a jerrycan; on the flight deck two oil drums.
Any CC0 Poly Haven model can be used this way (`scannedProp`), holding its real weight.

**Ready-made assets are not kept in the repository**: photo textures and scanned models are loaded from Poly Haven
(and the Khronos samples) when a scene needs them (render/assets.js); only what is made from them is kept (the reduced
skull, a statue's solid shape as voxel cells in its library object's entry). Without a connection the scenes still
work, with plain surfaces and the objects shown as their voxels. (Poly Haven has no people: the guards are our own
figures.)

## The camp island

Another island of the carrier's world (the place *Military base (camp island)*, zone `camp`;
`?scenario=campIsland`, and `campNight` at night), south-west of the lake house (tools/authoring/lands/campIsland.js): a drone camp
(library/models/droneCamp.json over its layout file props/military/drone-camp: tents, the operations desk, launch pads with drones, radio mast and jammers, as objects of the
voxel world) inside a ring of bastions on a level pad in the west, powered by a **solar park** (library/models/solarPark.json)
and a **wind turbine** (library/models/windTurbine.json) beside it, their cables on the ground to the camp's power panel. Across
the middle runs a **ridge** (11 m); behind it, in the east, a grassy **landing ground** with a pier (a boat to the
island). The HQ corridor (sprinklers) is an indoor place in the camp, drawn with the camp round it
([the place round an indoor place](places-and-zones.md#the-place-round-an-indoor-place)).

- **Power** (sim/power.js, every heat step): the turbine takes the weather's wind at its hub (the wind at 2 m by the
  1/7 power law), turns into it at 6°/s, idles below cut-in (3 m/s), makes ½ρAv³·Cp up to its rating (30 kW at
  11 m/s), and above cut-out (25 m/s) is feathered and braked, starting again only below 20 m/s; its rotor spins up and
  down with inertia at a tip-speed ratio of ~6.5. The panels take the weather's sunlight (the season's sun through
  clouds, rain and fog) by the sun's height and the angle it meets them (beam and sky light), less 0.4 %/K for hot
  cells and the inverter's 4 %. The sun's direction comes from the sky if there is one (`sim.sky.sunDir`,
  `world.sunDir`, `weather.sunDir` or `weather.timeOfDay`), else a midday sun of the season from a little east of
  south. A 1 kWh battery in the park's container evens it out. Short of power the floodlights (on at night) go out
  first, then the operations (monitors, map, the drones' and jammers' lights). A panel blown away or burnt gives
  nothing; the turbine's nacelle or the park's inverter gone, nothing at all.
- **The patrol** (library/models/campPatrol.json): a squad of four soldiers (call sign Kilo: a commander, a gunner, two riflemen,
  in armour) walks a round of eight corners about the camp outside the bastions, in file (ai/enemies.js), and becomes a
  fire team the moment it sees or hears you (ai/squad.js). Soldiers, not guards: they do not light fires to lure you.
- **Deploy**: Play › *Deploy: the camp island, behind the ridge*, the *Deploy here* entry in Edit world's places list,
  or `?deploy=camp` (or `?scenario=campIsland&walk=1`) puts you down walking on the landing ground, out of sight of the
  camp and its patrol (test/campIsland.test.js traces every line of sight). The jet can fly there too.
- **From their files** ([PLAN3 GZ](../../plans/history/plan3-gr-hb.md#phase-gz--buildings-props-trees-and-machines-from-their-files-filesprops)):
  the turbine's tower, nacelle and rotor are the pieces of public/library/objects/machines/energy/wind-turbine on its
  entry's pivots (yaw, rotor), at the drawing's level of detail (lod1, lod2), scaled to the hub height; its foundation
  is voxels. The radio mast is machines/comms/radio-mast's Mast piece, its red region the blinking beacon. **The
  camp itself lays no prims of its own**: it is library objects laid by a layout file for its radius, gate, drones
  and jammers (the library's layout file `props/military/drone-camp`, laid for the placement's radius, gate, gate gap,
  drones and jammers: its ring of bastions a polar repeat with a gap, its spots its points; FEAT-485, WP-AUDITPORT2; the
  camp page's ring is the same file): the HESCO bastions (`props/military/hesco-bastion`), the command and crew tents
  (`tent-command`, `tent-crew`) and the small pieces: `ops-desk` (top, steel end frames, electronics rack),
  `launch-pad` (slab, painted H), `mast-foot` (the concrete foot and the mast's steel tube to 9 m as voxels; its
  lattice is the radio mast's file), `jammer-case`, `power-panel`, `lamp-pole` and `sandbag-wall`. Their hidden parts
  are the voxels (they burn and are blown away with them); their drawn parts are drawn instanced
  (render/villageDrawing.js kind `camp`: one draw a piece's part, ~30 draws for the camp). The screens, drones, lamp
  heads and lights stay render/campPower.js's. Made by `git e0001b44:scripts/makeCampFiles.mjs` (`--check`: each file's voxels'
  volume against the old prims'). The camp stage below draws the same files.
- **Level of detail** (render/campPower.js): the rotor, the panels (one instanced mesh) and the camp's screens and
  lights by their size on the screen; frames, cables, drones and antennas go first; the soldiers are the characters'
  own (render/enemies.js).

## The drone operations desk (camp stage)

An editor stage (src/editor/camp/stage.js: `mountCamp(el, { onExit })` → `{ show, hide, dispose }`, markup and CSS inside
`el`, class `campst`); `camp.html` (scenario **Military camp: drone operations desk**, scene `droneCamp`) mounts it on
its own. A camp with a swarm of drones flown by the group logic of the [drones](https://github.com/Eli2604/drones)
repo, a git submodule in `vendor/drones` (clone with `--recurse-submodules`, or `git submodule update --init`). The
operator walks to his desk in the command tent: a monitor per drone (its camera and status: leader, battery, GNSS,
link to the camp) and a tactical map of where each drone last reported. Jammers cut GNSS or the radio link to the camp;
place more with *Place jammer*. `node scripts/build-rig-artifact.mjs out.html camp` builds it as one file. The desk
(with the tactical map's board and post), the monitors' housings, the chair and the sandbags are library objects
(buildings/parts/camp/desk, desk-monitor, desk-chair, sandbag: tools/authoring/makeCampDesk.mjs; FEAT-492), placed
from the scene file's `camp`; the monitors' screens and the map's picture are the page's (their feeds).
