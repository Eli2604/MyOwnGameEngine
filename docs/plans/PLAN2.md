# Plan 2 — showcases that show it, and the next round of the world

> **History.** This plan is done (J in part) and kept as it was written; it is indexed in [the plans' history](history/README.md). What is planned now: [the plans index](README.md).

Status: phases A–I **done**; J built in part (the harbour stands in the Port city; its cranes and carriers do not move yet); K and L **done**. The next round is [PLAN3.md](PLAN3.md).

Branch `plan-humans-world`, after [PLAN1.md](PLAN1.md) (all its phases built). This plan answers two things:
the review of what was built (the showcases did not show it), and the next round of requests.
Each piece: implement, node tests, a browser check where it is visual, commit; the full suite at
each phase end.

## Phase A — the review: make the showcases show what was built

**Status: Done.**

| # | Piece | What |
|---|---|---|
| A1 | **Test track** | A dirt circuit (soil and gravel: ruts, spray, dust), the SUV lapping it by itself (a driver in its seat, `lap` waypoints: `ai/carDriver.js` driveTo per point), a bumpy section (humps left and right: the suspension working), a **water puddle** it drives through (splash, wet tyres), a **drift area** (wet polished concrete: low grip; the lap takes it sideways), walls and crate stacks it clips on purpose (a `direct` waypoint: it does not plan round them): dents, parts off, bricks flying. The walk-in start beside the track, not in the car (that was the "blocks falling": you spawned inside it). |
| A2 | **SUV body** | Reshaped after the third-generation Cayenne's proportions and design cues (no badges or brand marks): the sloping bonnet between raised wing crests, horizontal four-point headlights, large trapezoid intakes, the side's character line and rear haunches, the roof falling to a raked tailgate with a spoiler lip, the full-width rear light bar, quad exhausts. |
| A3 | **Crag climber** | A climber (`models/climber.js`) who climbs a lane of a rock, tops out, walks/abseils back down and starts again: his hands and feet on the holds seen from outside; the camera near him at the start. |
| A4 | **Temple as an object of objects** | The temple becomes a composite: its shell (podium, walls, columns, roof) its own, everything in it the existing objects as children (`candle`, `candelabra`, `torch` for the braziers, `spiderWeb`, doors from `doors.js`) instead of rebuilt inside. It moves into the **fantasy world on the mountain**, with a path from the forest up to it; the `temple` scenario goes (its link opens the fantasy world at the temple). |
| A5 | **Play slower than edit** | Profile both; find what play adds (the walk-in's air at full resolution, sounds, figure updates, the GPU air fallback "waiting for the GPU") and fix the worst. |
| A6 | **A showcase page** | `showcase.html`: a card per feature (skill tree, webs, gas, anatomy vision, ambush, intel, climbing, SUV, magic, temple, …) with its link and how to try it. |

## Phase B — trees: leaves and flowers through the seasons

**Status: Done.**

- **Growth** per species (`models/tree*.js` species table): leaf-out (budburst day, how fast), the
  leaf colour through the year (spring light green → summer → autumn colours per species: oak
  brown, maple red, birch yellow), flowering (cherry/apple pink-white in April, chestnut candles
  in May, lime in June), evergreens keeping theirs (needles shed a little all year).
- **Shedding**: by the season (autumn: most of the leaves; spring: the petals after the bloom) and
  by the weather (a gust past a threshold strips the loosest; rain beats petals off; frost browns
  and drops). Each shed leaf or petal a particle: it flutters down (drag, a tumbling flat plate),
  **lies on the ground** round the tree (a litter layer that grows, wets, rots slowly, burns), and
  is **whirled up** again by the wind (the air grid's velocity; eddies behind walls) and by cars.
- **Sound**: the rustle of the leaves in the wind (by how many there are and how hard it blows;
  a dry autumn rustle differs), the patter of falling leaves, litter scraping in a gust.
- Tests: leaf count per season per species; shedding in a gust; litter whirled by the air.

## Phase C — rain on everything

**Status: Done.**

- **Ripples** on water (rings where drops land, by the rain rate), splashes on the ground.
- **Wetting**: materials' moisture rises under rain (the existing `moist`), with their look:
  darker, glossier (roughness down), puddles forming in hollows (a water depth per ground
  cell, like the snow field), draining and drying after.
- **On glass**: drops that stay, grow, and run down when heavy (a drop field per pane, rendered
  as a normal map), on the windscreen too (wipers later).
- **On trees**: leaves and branches moving under the drops (a small random load), petals beaten
  off (B), wet leaves heavier.
- Tests: moisture rise and drying; puddles fill and drain; drops run down a pane.

## Phase D — glass

**Status: Done.**

- **Windows** as objects of their own (`models/window.js`): the pane translucent (transmission,
  tint), its **frame material** (wood, steel, aluminium, lead came, stone tracery), **inlets and
  mullions** (grid, single, leaded diamonds), the **type** (plain float, tempered, laminated,
  stained, gothic lancet / rose tracery), all defineable; windows in the houses, the church and
  the temple use it.
- **Reflection**: partly a mirror (Fresnel: more at a glancing angle), from an environment probe.
- **Breaking**: the pane breaks by its type (float: long shards; tempered: small cubes;
  laminated: crazes and stays): shards as rigid fragments that fall, bounce and **lie on the
  ground**; the **sound from the physics** (each shard's impact: its size and speed and what it
  lands on, through `audio/physics.js`).
- Tests: shard sizes by type; shards come to rest; sounds per impact.

## Phase E — the sky

**Status: Done.** Shortfall: a weather zone's wind acts on trees and litter only; the air grid keeps the world's wind ([docs/TODO.md](../engine/weather-sky-water.md#known-limits)).

- **Clouds**: a cloud layer (cover, height, kind: cumulus, stratus, storm) drifting with the
  wind; **cloud shadows** moving over the terrain (a shadow map of the cloud layer on the sun).
- **Localized weather**: weather zones (a shower over one hill, fog in a valley, snow on the
  mountain): rain, wind, fog, temperature per zone, blended at their edges; the weather system
  steps each.

## Phase F — editor objects: lights, alarms, gravity

**Status: Done.** An alarm's `response`: `careful` (its guard team's commander sends two men to
look) or `rush` (all the team's men run to it and search round it; sim/alarms.js, ai/squad.js;
test/alarms.test.js). The 6 flood lights nearest the eye are real spot lights; the other lit ones a
cheap stand-in, a soft pool of light where each beam falls (render/lamps.js; test/lampPool.test.js).

- **Directional lights** (spot / flood lights on poles and walls: angle, range, colour, on/off,
  a switch): they light the scene and the agents' sight (the dark-sight rule).
- **Alarms**: a siren/bell object with a button or a sensor (motion, door, tripwire); the user
  or an agent sets it off; guards and squads respond (alerted, go to where it was set off).
  **The base camp** gets flood lights over its inside and an alarm, the gate a light and a
  camera/alarm to see incoming traffic.
- **Gravity zones**: an area (box or sphere) with its own gravity direction and strength (0 g
  outside the space station: everything floats; a low-g moon; a sideways field), for bodies,
  debris, particles, people.

## Phase G — humans: more acts

**Status: Done.**

- **C4**: the pack off and set down before him, the charge out, placed on the wall, the pack back
  on, off to a safe distance in cover, the trigger: the breach blows (the wall's voxels, its
  blast). A skill node; the squad's breach can use it.
- **Spear** (thrust, throw), **bow** (draw, loose; the AI uses it; the player's bow exists),
  **laser cutter** (a beam that cuts a slot through voxels by its power and the material: steel
  slowly, wood fast; sparks).
- **Bound hands**: zip ties or cord, in front: what he can still do (walk, sit, no weapon, no
  climbing); a captive; cut free with a knife.
- **Sitting** on a chair (any chair object): the pack off first if he wears one, then sits.

## Phase H — the catapult (fantasy world)

**Status: Done.**

- A siege catapult (a mangonel / bolt thrower on a frame) with its **crew**: two men haul the
  arm down with ropes on a windlass, one drags bolts from a pile and loads one, one takes a torch
  and lights the bolt's head, the commander calls ("loose!") and one **cuts / pulls the release**;
  the arm swings (a physics-driven release: the spring's energy, the bolt flies as a projectile,
  burning: it sets what it hits alight).

## Phase I — military equipment

**Status: Done.** Shortfall: no AI crew drives the tank; it fires by itself only at a fixed target ([docs/TODO.md](../engine/vehicles.md#known-limits)).

- **A main battle tank** (Leopard 2 class): hull, turret on its ring, gun with elevation, tracks
  (drivable: track physics on the per-wheel model of PLAN 11: road wheels, idler, sprocket,
  skid steering), its gun firing (ordnance). **A rocket launcher truck** (HIMARS class: 6×6
  truck, the launcher pod elevating and traversing, ripple fire). **A naval launcher** (Mk 141
  Harpoon canisters on a ship's deck). Original models after their class and proportions, no
  markings.

## Phase J — the harbour

**Status: Done.** The container terminal in the Port city world (PLAN3 phase AH:
`?scenario=portCity&deploy=harbour`): src/portCity.js (the place), models/port.js (the quay, the
ship-to-shore gantry cranes, the moored container ship, the stacks in blocks, the straddle carriers,
the reefer rack, the rail spur, the gate), models/portCoast.js (the coast it stands on);
src/harbour/terminal.js (at work: the ship's calls scheduled, the cranes discharging and loading
her, the straddle carriers between the apron and the yard's stacks, with their machines' speeds and
accelerations, the spreaders swinging, the lanes' locks; [world-and-places.md](../engine/world-and-places.md#the-container-terminal-at-work-srcharbourterminaljs-renderterminaljs)),
render/terminal.js (all of it in seven instanced draws); test/portCity.test.js, test/portTerminal.test.js.
Not done: the moving equipment is not voxels (walked through); the hull does not sail; the gate's
lorries and the rail spur's train are not served; nobody on the quay.

- An island with a **container terminal** after Antwerp's (Deurganckdok type): a long straight
  quay with ship-to-shore gantry cranes, a container yard of stacks in blocks with straddle
  carriers (and stacking cranes), a rail buffer, gate and truck lanes, warehouses, offices, a
  docked container ship being worked; equipment and people moving (cranes lifting containers,
  carriers driving), so it is alive.

## Phase K — the house furnished

**Status: Done.** The furniture as rigid bodies: sim/furniture.js (the bodies, people shoving them, glass and china breaking, the fire coupled through the air grid, collapse into embers, seats and beds from the pose), models/furniturePieces.js (the catalogue: sofa, armchair, chairs, dining, coffee and side tables, floor and table lamps, bookshelves with their books, vases, plants, a TV and its stand, beds, nightstands, a wardrobe, a desk, pots, plates, glasses, mugs, a kettle, a bowl; rugs stay flat voxels), models/furniturePiece.js (one piece in a scene), models/furnishedHouse.js and the `furnishedHouse` scenario (agents sit on its chairs and sofa), render/furniture.js; the city's interiors furnished with bodies (src/city/furnish.js with `bodies`, models/cityBuilding.js), their residents sitting and sleeping on them (src/city/life.js `onFurniture`); test/furniture.test.js. See [physics-and-sound.md](../engine/physics-and-sound.md#furniture-as-bodies-simfurniturejs-plan2-k). Left: water does not wet a part, plastic does not melt, the AI walks through furniture ([docs/TODO.md](../engine/physics-and-sound.md#known-limits)).

- Furniture and design objects (sofa, chairs, tables, lamps, shelves with books, vases, plants,
  rugs, a TV, kitchen things) as **physics bodies**: they fall, slide, tip, break (glass, china)
  and burn; agents sit on chairs (G).

## Phase L — models from real 3D files

**Status: Done.** The model library and the object editor (editor/modelLibraryUi.js,
editor/modelStore.js), the files read and voxelised (models/meshTools.js), the `imported` object
(models/imported.js); described in [docs/engine/editor-and-tools.md](../engine/editor-and-tools.md#models-from-real-3d-files-the-model-library).
Shortfalls: no online source yet (Poly Haven, Sketchfab need a key); a box or a hull is all of one
material ([docs/TODO.md](../engine/editor-and-tools.md#known-limits)).

- An **object editor** that maps an object to a 3D model file (glTF/GLB, OBJ): import, scale,
  orient, its collision (a box, hull, or voxelised from the mesh: the scannedProp path), its
  material (what burns).
- A **model library** with search and a preview (thumbnails rendered on import), from local files
  and the project's own models. Online sources (Poly Haven, Sketchfab) need an account or API key:
  a source can be added when one is given.

## Order

A (the review) → B → C → D → E → F → G → H → I → J → K → L. Each phase ends with README sections,
TODO.md, the showcase page updated, and the node tests green.
