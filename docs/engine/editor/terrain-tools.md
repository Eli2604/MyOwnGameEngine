# Terrain: the ground edited from above

**⛰ Terrain** is the editor's mode for the world's ground, seen from above: brushes that shape, paint and
plant it, polylines that lay roads, rivers, routes and railways, its areas, a topographic map, the wind
on the map and the scene's weather. It is one of the editor's modes beside Play, Edit world, the Rig and
Story; see the [editor and tools index](../editor-and-tools.md). How the terrain object itself is built
(areas, characters, surfaces) is in [*Terrain* in world-and-places.md](../world/terrain-and-vegetation.md#terrain).

## Opening it and the camera

`?mode=terrain` opens it; in Edit world a selected terrain's properties have **⛰ Open in Terrain mode**.

- **Which terrain**: the scene's terrain is picked by itself; with several, a list at the top of the
  panel picks one. With none: **⛰ Take over this ground** (below) or **+ New terrain** (flat, covering
  the world, put first in the scene with what stood on the ground set on it). In a scene whose ground is
  built in code only **Take over this ground** is offered: a flat terrain laid first would lie under the
  generator's ground and its strokes would not show.
- **The camera** looks straight down over the whole terrain. Wheel: zoom; right button: pan; **V** tilts
  it to look in 3D (then the middle button, or Alt + drag, turns it); **F** fits it again. Top, Tilt 3D,
  Fit and Wind are also in the top bar's **▦ View** menu while the mode is on. The film and the movie
  timeline are not Terrain panes.

## Baking a placed city into the scene

A city placed in the world (Edit world › add › *City streets*: library/models/cityStreets.json, laid out from its seed as the
scene opens) is offered **🏙 Bake city into the scene** in the ⛰ Terrain panel (editor/cityBakeTools.js; FEAT-269): the
generator runs once and its city is written into the scene, as the Port city's is
([the Port city](../world/port-city.md#the-city-its-layout-its-buildings-their-insides)): its ground a terrain with its
streets as road routes and its railway as rail routes with the station's stops (the 🚆 Routing pane lists them), its
blocks and park as the terrain's areas, its trees and buildings placed objects where the streets object stood, the
place's `city` its layout (what its people and traffic read). One undo step; saving the scene keeps it, and nothing is
generated as it opens. Its buildings' insides are not made there (tools/authoring/makeCity.mjs scene makes a scene
file's).

**✈ Convert the airport into objects** (the same panel; offered while a procedural airport stands on the place's
terrains) makes each one the scene's own: its layout its own, its ground paved, its terminal and parking tower placed
library objects, a landside road and a rail link with their stops
([Airports and flights](../world/transport.md#airports-and-flights-wp-rt5)). One undo step.

## Taking over a ground built in code

Most built-in scenes (the intro's docks, the city, the great forest, the office…) lay their ground in
code. **⛰ Take over this ground** samples the scene's voxel ground into a terrain (`world/gen/terrain/groundTakeover.js`),
a few rows of columns a frame with a progress line under the buttons; the terrain is then put **last** in
the scene (the other objects keep their numbers, so their random details stay) and the scene is rebuilt
from it. One undo step.

- **The height map** (`world/gen/terrain/terrainHeightmap.js`, the terrain's `params.heightmap`), at the voxel size:
  per voxel column its top, how deep its column goes, its water, and what it is made of: a palette of the
  generator's layers from the top down (how thick each is, their colours and colour variation read back
  from the voxels' tints) and the nearest terrain surface (grass, soil, sand, gravel, paving, rock…).
- **Building**: the generator's ground is stripped first and the terrain lays it again into the empty
  cells only (`models/voxelizer.js` `buildScene`). Before any stroke the world is the same voxel for voxel
  (the docks, the city, the great forest, the village, the castle, the temple, the harbour: no voxel
  differs, tints within one step of 255). From then on the brushes, areas, roads and water edit the real
  landscape. Saving the scene (browser or scene file) keeps it; loading lays the terrain's ground in place
  of the generator's. A built-in scenario stays as in code until it is saved as a scene.
- **Where the ground ends** (per column): from its lowest solid voxel above the world's ground layer up,
  the voxels of a ground material (soil, grass, sand, gravel, rock, basalt, ash, mud; paving: concrete, a
  street's; *not* cut stone, sandstone or flagstones) laid by *the land*: the world's ground layer, or an
  object whose natural ground is the lowest voxel in at least 64 columns and 1 % of them (fantasyLand,
  portLand, the island, the city's streets, the colossus's rock; never a tree, a boulder, a camp's sand),
  then the land's water on it. The first voxel that is not (a quay's masonry, a building's slab, a trunk, a
  boat) is where the structures begin: it and all above it stay. The world's ground layer (y = 0) is never
  taken; its bare columns are ground of height 0 (a raise there lays its material: the surveillance post,
  the orchard, the crag).
- **Sizes**: the docks 5 KB saved (5 kinds of ground); the city (300 × 300 m, 1 m voxels) 33 KB saved,
  720 KB in memory while it builds (7 kinds); the great forest (96 × 76 m, 0.5 m voxels) 43 KB and 230 KB
  (4 kinds). Sampling takes 0.1–0.25 s in all, spread over frames. A rebuild costs the scene's own plus
  the strip and the terrain (~0.1–0.3 s for the city and the great forest).
- **Where a palette is not enough**: the island, the camp island and the dunes shade each column (or
  voxel) its own colour, and the colossus's rock has a banded skin at the waterline voxel by voxel; those
  come back with up to 12 colours per material (the island: 20 k voxels' tints off by more than a step, up
  to ~20 %; its height map 186 KB, 502 kinds; the camp 240 KB). A column of more than four layers keeps
  three and folds the rest into the fourth (the island: 69 voxels of basalt under its soil).

### Structures keep their top

A raise on a taken-over ground rises in a column only up to the first voxel not the terrain's above its
top as taken over (`world/gen/terrain/terrain.js` gives its prims a `cap`, the voxelizer stops the column there), so
a raise beside a building does not fill its rooms. A raised column is added to, not lifted: it is laid
down to its bottom as taken over, so no void opens under a house's floor.

## A stroke rebuilds only what it touched

`world/gen/terrain/terrainRebuild.js`: a brush stroke, a road, or an undo/redo of one on a taken-over ground does not
rebuild the whole scene. The terrain's field before and after (`terrainField`, a few ms) gives the cells
whose column changed (top, surface, make, depth, water, moisture), plus one cell round them; in those
voxel columns the terrain's own voxels are cleared and its prims laid again (`voxelizer.js`
`placeObject(…, { clip })`) into the empty cells, so the result is voxel for voxel what a full rebuild
lays (`test/terrainRebuild.test.js`). The world's lists are updated and the renderers mesh again only the
chunks whose voxels changed.

- **Undo and redo** of a stroke go the same way (`editor.js` restore → `terrainMode.js` `quickRestore`:
  the scene differs only in the picked terrain's brush layer). In a scene of places (the Port city's
  city) the layer is in the scene's JSON twice; `quickRestore` takes it from every place the marker
  stands. The scene is kept for undo in one `JSON.stringify` pass (`editor.js` `sceneText`).
- **Measured** (browser, 2026-11-28, the city, a 1.5 m raise beside a building): stroke 0.34 s, undo
  0.20 s, redo 0.19 s.
- **Still a full rebuild**: painted vegetation (it adds objects), a turned terrain, a change of its size,
  the vegetation its areas planted in the box, a boulder field. Character areas (volcanic heat, snow) are
  laid in place like a stroke (the heat and the snow are compared too; the geothermal sources are
  replaced as a set). A swarm stroke changes no ground.

## The tools

The panel on the left holds the tools, grouped under **Brushes** and **Polyline**
(`terrainMode.js` `TOOLS`, `TOOL_GROUPS`). Keys **1**–**9**, **0** pick the first ten (Areas … Road).

| Tool | What it does |
| --- | --- |
| **◩ Areas** (1) | The terrain's areas as in Edit world: the list, + Hill / Pit-lake / Plateau / Patch / Polygon and the presets below, the picked one's fields, its vegetation. In the view their outlines and the picked one's handles: drag the centre (or anywhere inside) to move, blue side handles to size, the green one beyond its edge to turn, a polygon's corners; Shift + click on a polygon's edge adds a corner, Ctrl + click on a corner removes it; Del, Ctrl+D, Esc as in Edit world. **+ Place**: an area that changes nothing of the ground (height 0, its surface kept), a home or patrol area agents keep to ([Groups › a place in the world](groups.md#a-place-in-the-world-home-and-patrol-areas)); every new area has an `id` (kept as it is renamed) that groups and patrols name it by. The picked area's **Home set-up** folder sets it up round its rally point as a campfire or a military camp the group lives in (library objects fitted to the ground; the rally point drawn as an orange ring and cross): [Groups › home set up round its rally point](groups.md#home-set-up-round-its-rally-point-a-campfire-a-military-camp). |
| **▲ Raise**, **▼ Lower** (2, 3) | By the strength, in metres. |
| **≈ Smooth** (4) | Strength 1: fully. |
| **▬ Flatten** (5) | At the height where the stroke begins, or a height you give. |
| **∿ Noise** (6) | Rough ground, ± the strength. |
| **🖌 Paint** (7) | A surface: grass, soil, mud, sand, gravel, paving, rock, volcanic, ash, snow, water, lava, and the new grounds (white and black sand, pebbles, desert, beach, sea grass, kelp, coral, seaweed, hot spring, glacier, hot ground). |
| **🌲 Plant** (8) | Trees by kind or a mix (density, age, how much the ages vary), shrubs, flowers, mushrooms, grass tufts, dead wood, spider webs, stones: the settings are each stroke's. Planting nothing clears it, the areas' vegetation too. The three forests and the bamboo grove in one click (below). |
| **⌫ Erase** (9) | Undoes the brushes where you paint (heights back, paint and planting away). |
| **⛙ Road** (0) | Click the points of a road or path; **Enter** (or a double click) lays it: a strip of its surface (gravel, paving, soil…) and width, the ground across it levelled to its line (smoothed along it), blending back over its shoulders, its vegetation cleared. **Backspace** takes back the last point, **Esc** drops it. |
| **〰 River** | Polyline: a water path along waypoints, a stream, mill race, channel or canal. Fields: width, depth, banks, lining, level and fall, flow and its source and mouth. Each waypoint can set its own values, and its handles can be dragged. The simulation gets its current ([water paths](#water-paths)). The assistant's `layWaterPath` lays one with all of them ([from the assistant](#water-paths-from-the-assistant)); `paintRiver` / `editRiver` set the older fields. Kept in `world/gen/terrain/terrainLayer.js`. |
| **⛙ Route** | Polyline: a highway, rail line, path or canal, part of the waypoint network (below). |
| **🛤 Railway** | Polyline: a ballast strip for tracks, in the same network. |
| **🚏 Station** | Polyline menu: click beside a drawn route to put a named station on it (railway or metro station, tram or bus stop, port, pier, landing stage, beach, anchorage, airport), snapped to its line, with its platforms (berths, gates) and dwell; lines through a route's stations with their timetables, run in Play ([routes, stations and services](../world/transport.md)). The 🚆 Routing pane (the scene's tools; a button here too) shows the network, a line's timetable as a table and its time–distance graph, its stations reordered, the departure boards and a time of day previewed ([the routing pane](../world/transport.md#the-routing-pane)). |
| **⛴ Sea route** | Polyline over the water: a boats' route, each point snapped into water deep enough for the vessel's draught, the line green where deep enough and red over land or shallows as it is drawn ([sea routes](#sea-routes)). |
| **🪸 Reef** | A reef under water ([below](#a-reef-painted-under-water)). |
| **🏜 Dunes** | The Dunes scene's dunes: rows shaped by the wind, a blow-out, paths, marram grass in tufts, of a material (sand, white sand, black sand, pebbles, desert sand). |
| **📍 Walk-in start** | At the panel's top, beside ✂ Cut away; the same as the sub navigation's 📍, which it arms ([the scene's starts](editor.md#the-scenes-starts-fire-deploy-walk-in), FEAT-380). The pointer becomes a pin (a CSS cursor image, `editor/surfaceBrush.js` `PIN_CURSOR`, its tip the point clicked) and no brush ring: a green marker (a circle on the floor and a post to the eye's height) shows the spot under it. Click any floor (ground, a gallery underground, a room, a deck) to set where the player walks in; kept in the scene (or the place) as `walkStart`. |

**🌿 Ivy and 🪨 Boulders are not Terrain brushes** (FEAT-309): they are coatings of an object, painted in
📦 Objects › Materials › Coatings ([the Objects editor](objects-editor.md#coatings)). In Edit world an object's
menu (**🌿 Ivy brush on it…**, **🪨 Boulders brush on it…**) makes that brush work on it right there, only where it
passes (FEAT-326, `editor/coatBrush.js`), kept with the scene's copy of the object (a code-built one too); a
library object's own coatings (every copy) are painted in Objects (**📦 Coat it in Objects (every copy)…**). Ivy and boulders painted before (a place's
`surfacePaint` ivy strokes, boulder objects, a terrain's ivy cells and their climb faces) load and build as they
did: nothing to migrate.
| **🌋 Lava stream** | Along a line: a channel dug to the depth, filled with lava, its bed and banks. |
| **❄ Snow field** | Paints snow on the ground. |
| **❄ Avalanche slope** | A snow-covered slope with an avalanche potential. |
| **🦋 Swarm** | A region of insects (butterflies, dragonflies, midges, moths) or small fish schools (only in water; refused on land): density and species mix, laid out only near the eye, posed in the GPU (`world/gen/terrain/swarmPaint.js`, `render/swarms.js`; kept in the layer's `swarms`). |

**Brushes on any surface** (FEAT-264): in a place without a height-field terrain (the catacombs, an
interior, a gallery under rock) the brushes paint on the surface the cursor is on: raise, lower,
flatten, smooth, noise, paint (fluids and snow too), lava stream, snow field and swarm are kept in the
place's `surfacePaint` list and rebuilt with it (`world/gen/terrain/surfacePaint.js`, `editor/surfaceBrush.js`).
**✂ Cut away** (FEAT-308; at the top of the panel, its own line saying what it does): a section view,
everything above a height hidden (the renderer's clipping plane) so the floors under a roof can be seen and
painted; the pointer, the brushes and the walk-in start go through what is hidden. On by itself underground and
indoors (at the commonest covered floor plus `cutaway.aboveFloor` of `surfaceBrushes.json`; the line says so);
its **Hide above** slider sets the height; the button reads *✂ Cut away: on (section view)* or *off*. A brush that cannot apply says why in the panel (vegetation and reefs need open ground, fish need
water, lowering stops at the world's bottom, and so on: the texts are in `surfaceBrushes.json` under
`refusals`).

**Brush settings**: a radius (**[** **]**), a strength and a falloff (0: a hard edge). The stroke is
previewed over the ground as you draw (its cells, coloured by the tool) and applied when you let go: one
undo step. Polylines show their hint line while drawing (Enter or double click lays, Backspace: last
point away, Esc: drop).

**Under the tool's settings**: **Water level** (where painted water stands: a painted pond is dug at least
40 cm under it; the base surface's water or lava), **Ground** (the terrain's own size, base, surface,
grass), **Brush layer** (how many cells are shaped, painted, planted; clear it).

### Water paths

The **〰 River** tool lays water paths along waypoints (FEAT-235 W1, `world/gen/terrain/waterPaths.js`). Click the
waypoints, **Enter** lays the path: its channel is dug, its water painted and the simulation gets its current.
The **New path** fields:

| Field | What it does |
|---|---|
| Kind | stream (earth bed, low banks), race (a mill race: timber), channel (stone), canal (stone, wide banks). Choosing a kind sets its lining and bank height. |
| Width, Depth | The channel's width (m) and the bed's depth under the water (m). An earth bed is rounded across, a lined one square. |
| Banks over the water | The bank's height over the water (m). Where the land is lower than that, an earth bank is raised as a levee. A lined path gets a wall and a towpath at that height (masonry or planking). |
| Lining | earth (mud, sand, gravel or rock banks: the *Earth bank surface*), stone (an `ashlar` bed: the `channelStone` surface) or timber (an oak bed: `channelTimber`). The lining also sets the roughness used for flow by the fall (Manning n 0.03, 0.017, 0.013). |
| Its own water level, Level at the start | Off: the water stands at the layer's painted water level, as before W1. On: the level (m over the terrain's base) at the first waypoint. |
| Fall to the end | How far the level falls (m) from the first waypoint to the last. Between them it falls by the distance along the path. A drop of more than 0.25 m between two stations is a sill the water pours over. |
| Flow | The discharge in m³/s. The panel shows it in l/s too. **0**: set by the fall (Manning's v = R^⅔·√S / n at the first waypoint, times its cross-section). |
| Source, Fed from | spring, sea, lake, pump or none. With **none** the water is still. Fed from names a terrain area with water (a pond, a reservoir), recorded only. |
| Runs out into, Its mouth | none, sea or lake (and which area). A path into the sea runs on a few metres into it. |

**A kept path** (the *Water paths in this terrain* folder) has the same fields. A change to its shape (kind,
width, depth, banks, lining, level, fall) lays its channel again, as one undo step. Its **waypoints** show as
handles in the view. Drag one to move it, and the path is laid again along the new points: its old channel is
filled first where the new one does not run (FEAT-235 W4, world/gen/terrain/terrainLayer.js `fillRiver`: each cell of the old
bed and banks given the layer's height change of the ground just beyond its banks, interpolated across the path,
so the terrain's own shape comes back; its water, lining and bank surfaces taken off; a cell of another path's
channel kept). The same holds for a path made narrower or shallower. Pick one (click it,
or use the Waypoint list) to give it its own width, depth, bank height, lining from there on, and water level.
The path's values apply between the waypoints that set none, and **Back to the path's values** clears a
waypoint's own values. The info line gives the flow and the speed at each waypoint. The arrows in the view show
the speed along the path: faster where it is narrower or shallower.

**The water in the simulation.** When the terrain builds, each path becomes a river of `sim/river.js` (stations
every 0.5 m, at the level the water was laid to). Its current is v = Q / A through each cross-section, so the
water runs faster in the narrows and in shallow reaches. Where a path crosses a pond or lake (open water wider
than the path at its level), that station spans the water, so the current is slow there. The water surface
shows the flow: foam streaks move at the water's speed (render/waterworks.js), with white water at sills and
round rocks. Things in the stream are described on [water on the land](../weather/land-water.md#water-paths-the-current-and-what-is-in-it).

A path laid on a taken-over ground updates in place (world/gen/terrain/terrainRebuild.js `relayRivers`). Its current is
laid again with the ground.

Saved in the scene: each path in the layer's `rivers` with `kind`, `bankHeight`, `lining`, `level`, `fall`,
`source`, `sourceArea`, `mouth`, `mouthArea`, and `wp` (per waypoint: `width`, `depth`, `bankHeight`, `lining`,
`level` or `bed`) when a waypoint has values of its own. A river saved before W1 (name, points, width, depth,
flow, bank) loads as an earth stream from a spring at the painted level, with no fall.

### Structures on a water path

A sluice gate, a weir, a water wheel, a lock (two gates) or a culvert goes **on** a path (FEAT-235 W2,
`world/gen/terrain/pathStructures.js`). They are library objects with parameters (props/water/…:
[layouts with parameters](../world/models.md#layouts-with-parameters-a-library-object-for-any-value)), laid for any size.

- **From the terrain editor**: in the *Water paths in this terrain* folder, pick the path and a waypoint, choose the
  **Structure** and press **+ Structure at this waypoint**. It is put on the path there (one undo step).
- **From Edit world**: place one from *+ Add* near a path (within 2 m of its banks), or drag one there. It snaps to the
  nearest point of the nearest path. Dragged away from every path, it lets go and stands where it was put.
- **On the path** it stands on the bed, on the path's line, turned so that its x runs with the flow (its gate, its
  sill, its wheel's axle across the channel), and takes the path's size there: a gate's or a lock's width is the
  channel's and its height the water's plus the banks'; a weir's width is the channel's, its crest no higher than the
  banks; a wheel is no wider than the channel (less 0.3 m), and an undershot one has its axle at the water level (never
  so low that the wheel would cut its bed); a culvert's bore is the channel's width. Its other values (a gate's time and
  latch, a wheel's paddles and load, a weir's apron) are set in Edit world.
- **It follows the path.** The link is saved with the object: `onPath: { path: <the path's id>, s: <m along it>,
  terrain: <the terrain's index> }` (`lat`: m to the path's left). Every time the scene builds
  (models/voxelizer.js `buildScene` → `followPaths`) the structure is placed and fitted again from the path as it
  is now: drag a waypoint, narrow the path, and what is on it moves and fits with it. A path change on a taken-over
  ground rebuilds the scene when anything stands on a path. Undo and redo restore the link with the scene.
- **The water goes through them** (FEAT-235 W3, `sim/pathReaches.js`): the structures cut the path into reaches, each
  with its own level. A shut gate holds the path's water back: behind it the level rises to the banks (what comes
  over them runs off on the ground), below it the path runs down, and there is no current through it. Let go, it is
  drawn up and the water goes through as a jet by the head across it, until the levels even out. A weir holds the
  water behind it at its crest and spills over it. A lock's walls and gates are as high as the upper reach's banks;
  with **Its keeper works it** (`cycle` s) it empties its chamber to the lower level, opens its lower gate, shuts it,
  fills by its upper paddles to the upper level, opens its upper gate, and so on. An undershot wheel is turned by
  the path's flow at its axle; an overshot one by its flume, its tail water the path; its flume's head at the end of
  another path (a leat on its bank) carries that path's flow. A **flume** (*+ Add › Water*) with its head at a path's
  end carries the path's water to its lip, up to its own flow: the waterWorks pond is fed so; at a **cistern**'s outlet it
  carries the cistern's water (FEAT-325,
  [where the water comes from](../weather/land-water.md#where-the-water-works-water-comes-from)). Details:
  [a path's reaches](../weather/water-force.md#a-paths-reaches-gates-weirs-and-locks-on-a-water-path). A stone or timber
  path's lining is drawn as its own bed, walls and copings along it (render/pathLinings.js), not the terrain's cubes.
- **On its bank** (WP-W5, `BANK_STRUCTURES`): a **spout** or a **tipping trough's frame** dropped or dragged within
  4 m of a path's edge (waterPaths.json `bank.reach`) is linked by its side, `onPath: { path, s, lat, turn }`
  (`lat` + its left bank, − its right; `turn` ° beyond facing the path): it keeps that place beside the path and
  that turn to it when the path moves, as the structures on it do, at the ground's height there and its own size.
  Dragged farther off, it lets go.
- The ring's turn and the size fields the path sets are taken from the path at the next build. A removed path leaves
  its structures where they stood, their link kept (it holds again if a path of that id comes back).

### Water paths from the assistant

Three tools in the assistant's `terrain` group (FEAT-235 W4, `editor/assistantWater.js`;
[the assistant](assistant.md#scene-terrain-and-world)):

- `layWaterPath { points: [[x, z], …], name, kind, width, depth, lining, level, fall, flow, source, id }`: a path
  laid along the waypoints (world metres) as the 〰 River tool lays it. Previewed, then applied as one undo step.
  The same name lays it again: its id is kept, the fields not given stay as they were, its old channel is filled,
  and what stands on it follows. Its result gives its id, length, flow (m³/s) and speed at its start.
- `putOnPath { type, path, waypoint | at, params }`: a `sluice`, `weir`, `waterWheel`, `canalLock` or `culvert`
  put on the path (by name or id; the first if none) at waypoint n (1 the first) or `at` m along it (the middle if
  neither), linked to it as one placed from the terrain editor (above). A `spout` or a `tipFrame` (the tipping
  trough's frame) stands on its left bank there, turned to pour across into it, linked by its side (WP-W5): it
  follows the path when it moves. `params` are the structure's own (a gate's `openAt`, a wheel's `kind`, a lock's `cycle`);
  a name it does not have is named back in the summary.
- `operateWater { id, action, seconds }`: a sluice gate held (`hold`) or let go (`release`), a lock's keeper set
  to work (`cycle`, each gate open `seconds`, 30 by default) or stopped (`stop`); `id` the object's (the first
  gate or lock if none). In Play it works the running world at once (sim/waterForce.js: the gate's `release` or
  `shutNow`; sim/pathReaches.js: the keeper's `cycle` and stage) and saves nothing. In the editor it sets the
  placement's `openAt` (`release` at `seconds`, 1 by default; `hold`: 0, held by its latch) or `cycle` (0 on
  `stop`), one undo step.

Tests: `test/assistant.test.js` (a path laid, a gate, a wheel, a lock, a spout and a tipping trough put on it, worked
in the editor and in Play, laid again with its old channel filled and what stands on it and on its bank following);
`test/waterPathsW5.test.js` (a spout and a trough dragged beside a path, the path bent: both carried on their side).

### Route features and the waypoint network

The Route and Railway tools (`world/transport/routes/routeNet.js`) take: how many **lanes** (1: one way); its **height**
above the base (above 0.5 m: a bridge, another route crosses underneath; below −0.5 m: underground); a
**bus** or **train** station at its ends; a **roundabout** at its waypoints (a ring with one arm per
route meeting there); a pedestrian **crossing** (the route splits in two with a crossing waypoint in the
middle); **streetlights** along its right side or down its middle; **waypoints** every ~15 m for the AI;
a named **showcase object** at its first waypoint. Every route is also a transport route of one record
([routes, stations and services](../world/transport.md)): its mode (rail, road, sea, air), the vehicles it takes, its
stations (🚏 Station) and the lines that run on it; a sea or an air route changes no ground and is no way for the cars.

The routes become one waypoint network: two routes that cross at different heights pass over and under
(no junction). The network drives the AI's routing (`ai/carDriver.js` `planRouteNet`), the city's traffic
(`world/life/life.js` `routeNetFromCityLayout`, `world/transport/routes/traffic.js` `planRoute`) and the HUD's mini map
(`ui/routeMinimap.js`, each showcase object marked in its kind's colour). Its objects are real meshes
(`render/routeProps.js`, library files: [shapes from library files](../rendering/renderer-core.md#shapes-from-library-files)): streetlight poles with lit lanterns, bus shelters and stop signs, train platforms
with a canopy, building and named sign, crossing and roundabout signs, and the showcase object by name
(bus stop, train station, streetlight, sign, billboard, bench, fountain, statue, flag, kiosk, arch,
planter, bin; any other name: a sign with that name on it).

### Sea routes

**⛴ Sea route** (Polyline menu; FEAT-236 SR1, `editor/seaRouteTool.js`, `world/transport/sea/drawnRoute.js`): a boats'
route drawn over the water. Its panel: the **vessel** (canoe 0.25 m, rowing boat 0.3, motor boat 0.45, sailing
dinghy 0.7, motor launch 1.2, ferry 2.5, frigate 4.8 m of draught) or a **draught** of its own; **loop** (back to
the first point) or there and back; a **name**. Each click is snapped to the nearest water at least the draught
plus 0.3 m deep, 1.6 m clear of shallows round it, within 30 m (`snapToWater`: the hint says how far it moved; a
click with no such water near is kept, red). The line is checked as it is drawn (`checkSeaLine`, every metre):
green where the water is deep enough, red over land or shallows, each point a cross of its own colour. The depth
is the terrain's water (a lake, its sea at the base water level) over its ground.

**Enter** (or a double click) keeps it in the terrain layer's route list as `{ id, name, kind: 'sea', points,
loop, vessel, draught }` (one undo step; the ground is not touched; a name already there replaces that route);
**Backspace** takes the last point back, **Esc** drops the line. The routes kept are listed under the tool
(rename, vessel, draught, loop, remove: one undo step each) and drawn as a boat sails them: where a drawn leg
crosses land or shallows, the sea planner's way round (`world/transport/sea/route.js` `planLeg`, the voyages'
planner) is used for that leg only (`seaRoutePath`); nothing is planned where the drawn line is clear. Sea
routes are not part of the road and rail network (`world/transport/routes/routeNet.js` leaves them out).

A **Voyage** object sails one by its name (its *Sea route* field; [voyages on a drawn route](../vehicles/ship-crew-and-voyages.md#a-drawn-sea-route)).
**Stops on it** (WP-SEASTOP): **🚏 Station** on a sea route puts a port, pier, landing stage, beach or anchorage
where you click, up to 40 m beyond the line (the quay): its moor point the water alongside, deep enough for the
route's vessel, and its heading along the shore (or the route); the panel edits the heading and how far off the line
it lies. A line through stops on several sea routes sails each drawn route and the sea planner's way between them
([stations on a sea route](../world/transport.md#stations-in-the-terrain-editor)). The timetabled service is FEAT-236
SR2 (WP-TR).

### Areas with a character, the presets and the forests

An area's *Character*: volcanic (its heat and vents), eternal snow (the snow line and the glacier), a
boulder field (how many, their size and spread); the desert's dunes, a beach's fall. Presets:
*+ Volcanic*, *+ Snow peak*, *+ Boulder field*, *+ Needle forest*, *+ Broadleaf wood*, *+ Jungle*,
*+ Hot spring*, *+ Desert*, *+ Beach*, *+ Reef*, *+ Bamboo grove*. A boulder field adds objects and
rebuilds the scene.

The Plant brush's **forests**: needle (spruce, fir, pine, larch over juniper and ferns); oak and mixed
broadleaf (oak, beech, maple, birch, plane over shrubs and ferns); jungle (the jungle giant on buttress
roots with lianas, kapok, fig, palms, tree ferns over ferns and banana plants); the bamboo grove (clumps
every ~2.5 m over a few ferns). Tree kinds in `sim/treeKinds.js` (beech, jungleGiant, banana, fern,
bamboo among them); the undergrowth's mixes in `models/vegetation.js` `SHRUB_MIXES` (a shrub kind
`mix: jungle`).

### Bamboo

`models/tree.js` `bamboo`, `render/trees.js`: a tree of kind `bamboo` is a clump of culms (its *Main
branches*, 9 by default) from a small disc of rhizome, each its own height and thickness, leaning out and
bowing at the top. Jointed: internodes ~10 cm at the foot, ~40 cm at mid height, shorter again up top; each
bark segment is three internodes with its foot on a node, so the culm shader (`BAMBOO_SIM_GLSL`) rings each
node (a darker raised ring, a pale wax band under it) and colours the culm waxy green to olive by age,
streaked, browner low in the clump's shade. Hollow (a third of a solid stem's wood): it burns quickly, a
crown fire running clump to clump; charred culms snap. A thin branch from every other upper node,
alternating sides, with `bamboo` leaf cards (fans of five to nine lance leaves); a plume at the tip;
evergreen (`sim/foliage.js`). Sways ×2.6 a tree's (`uSwayK`). Drawn instanced like every tree (TreeBatch),
leaf cards thinned and enlarged with distance, culms kept far off (`culm` segments).

## The brush layer

What the brushes do is the terrain's **brush layer** (`world/gen/terrain/terrainLayer.js`, its `params.layer`), saved
with the scene: a grid over the terrain (half-metre cells, a metre over a big one) of height deltas (cm),
painted surfaces (a palette of surface names) and painted vegetation (the strokes' settings), each
run-length coded as text; plus rivers, reefs (`reefs`) and swarm regions (`swarms`). `world/gen/terrain/terrain.js`
applies it when the terrain builds, after its areas: the deltas laid smoothly over the ground, the
painted surfaces put; the vegetation is scattered with the areas' (`models/voxelizer.js`
`expandVegetation`), a planted cell's replacing the areas' there. A terrain made larger keeps its strokes
in place.

## The map, the wind and the weather

- **🗺 Map** (**M**; `editor/topoMap.js`): a topographic map over the ground, top view and tilted: contour
  lines every *interval* metres (every fifth an index contour, darker), traced by marching squares over
  the height field and draped at their heights; the ground coloured by height (green lowland to white
  peaks, water blue by depth), or by its surface, or lines only; each tree a dot of its group's colour
  (needle, broadleaf, jungle and palms, undergrowth); a legend at the bottom right. Redrawn whenever the
  terrain changes.
- **🌬 Wind** (**W**; `editor/windMap.js`): the wind's direction and strength, flat over the map in the top
  view, at *Height over the ground* in the tilted view (arrows tilting with the air's rise and fall, hidden
  behind hills). As **arrows** on a grid (*Spacing*), each as long as its wind against the strongest there,
  or as **streamlines** from seeds round the hills and through the gaps (both ways, a midpoint step),
  coloured on a Beaufort ramp (calm blue, breeze green, strong breeze yellow, gale orange, storm red,
  hurricane magenta) with a legend. The wind is the simulation's air (`sim/airAt.js`: its grid, a hill's
  lee, gaps, a tornado's hose) where it has it, else the weather's profile at that height. Redrawn twice a
  second while ▶ Weather runs and whenever the weather panel changes; ~1–3 ms (arrows) to tens of ms
  (streamlines) on the main thread, nothing while off.
- **☁ Weather**: the scene's wind and direction, rain (snow at ≤ 0 °C), temperature, humidity, sunshine,
  fog, time of day and season (a season sets its typical air and sun), put into the simulation and the
  view at once (no rebuild: `main.js` `applyWeather`). **▶ Weather** runs the simulation here at *Run at*
  × real time (snow building and melting *Snow faster* × more): trees and grass sway, rain falls and wets
  the ground, snow builds; **⏸** stops it; **⟲ Back to the ground as edited** rebuilds the world as it was.
  The weather is saved with the scene (not an undo step).

## A reef painted under water

The **🪸 Reef** brush and an area of character **Reef** (*+ Reef*) make a reef where there is water, the
sea's or a lake's; on land they do nothing and say so ("⚠ A reef goes only under water…").

- **Shape** (`world/gen/terrain/reef.js` `reefCell`): the bed lowered to the reef's flat (*Depth*, 2.5 m under the
  surface by default), rocky outcrops from a noise, a crest along its seaward edge (*Crest*, m over the
  flat, where the ground falls away deeper than the flat), its edge falling to deep water as it was. Zones
  painted as it goes: coral on the crest and outcrops, white reef sand on the flat, sea-grass meadows in
  patches, kelp on the slope. A stroke over a painted reef adds to it (one reef, box and area grown).
- **Life**: *Life* scales a population of kind `reef` (fish schools, a grouper, an octopus, crabs,
  jellies, rays, a shark on a big one) by its area (`world/gen/terrain/reef.js` `reefLife`), saved in
  `params.layer.reefs` or the area, laid out only when the eye comes within 70 m and taken away past
  1.5 × that (`sim/seaLife.js` `spawnNear`).
- **Its small fish** come as a swarm region of the Swarm brush (`world/gen/terrain/reef.js` `reefSwarm`: damselfish, chromis,
  anthias, sardines, × its *Life*), made when the terrain builds and gone with the reef; they are posed on the GPU by
  `render/swarms.js`, spawned in 16 m chunks within 45 m of the eye, and swim and scatter as any swarm does.
- **Strength** (0..1) works as on the other brushes: how far a stroke takes the bed toward the reef's shape.
- **A taken-over ground** re-laid in place no longer doubles a reef's sea life: its life and its bed's dressing are
  laid again, not added (`sim/seaLife.js` `relaySeaSpawns`).
- **The Reef scene** is such a terrain (`world/gen/terrain/reef.js` `reefTerrain`). The assistant's `placeReef`
  ("put a reef off the beach": the shallows off the nearest beach, a strip along the shore; or at a point)
  refuses on land.
- **The bed** (`render/underseaDressing.js`, shapes in `render/reefMeshes.js`): eelgrass and turtle grass
  mixed patch by patch in tufts of narrow blades (5–12 mm wide, 20–60 cm tall), curved, tapered, green to
  olive to brown with paler tips, a little light through them; kelp on the slope; sea whips among the
  coral. Coral: brain corals, staghorns, table corals, sea fans (set across the current); the sea life
  draws its coral and sea grass with the same shapes. On the bed by zone: shells at their own sizes
  (cowries 2–8 cm, conches 10–30 cm, clams, scallops, urchins' tests; half sunk, spotted, banded, ribbed),
  coral rubble, sponges and stones, each kind a geometry from the Objects library's *nature/sea/sea-bed*
  (its figure.glb with each kind's sizes, colours and zones: `render/coverFigures.js`) and one instanced
  mesh. Sim materials: shells, tests and rubble `stone` (limestone); sponges `foam`; sea grass `seagrass`.
- **Motion**: blades lean downstream in the current (`world.sea.current`, a river's or whirlpool's where
  the eye is), flutter, and swing with the surge of the sea's biggest wave (more in shallow water), each by
  its own stiffness.
- **Levels of detail** (`render/coverLod.js`; the quality tier's `seabed` and `grassLod`): sea blades and
  land grass tufts in full near the eye, a share as a simpler mesh further (a sea-grass tuft of five blades
  in two rows; a land tuft of seven blades tinted by kind), a smaller share as a card further still (three
  blades in one row; two crossed quads), so a meadow fades into its ground; coral heads in full within
  `coralNear` m, a share simpler to `coralFar` m; bed things within `bed` m. Ultra reaches furthest, lowest
  the least.

## Files

- `src/editor/terrainMode.js`: the mode, its tools (`TOOLS`, `TOOL_GROUPS`), panel, camera, `quickRestore`.
- `src/editor/topoMap.js`, `src/editor/windMap.js`: the map and the wind overlays.
- `src/world/gen/terrain/terrain.js` (the terrain object, `cap`), `src/world/gen/terrain/terrainLayer.js` (the brush layer),
  `src/world/gen/terrain/terrainHeightmap.js` (the taken-over height map), `src/world/gen/terrain/groundTakeover.js` (sampling),
  `src/world/gen/terrain/terrainRebuild.js` (in-place rebuild), `src/models/voxelizer.js` (`buildScene`,
  `placeObject`, `expandVegetation`).
- `src/world/gen/terrain/waterPaths.js`: water paths (their fields, profile, stations, the rivers they give the simulation);
  `src/sim/river.js` (their current, what stands in it), `src/sim/stirrers.js` (`flowAt`, `streamStep`); test/waterPaths.test.js.
- `src/world/transport/routes/routeNet.js`, `src/render/routeProps.js`, `src/ui/routeMinimap.js`: routes and their network.
- `src/editor/seaRouteTool.js` (the ⛴ Sea route tool), `src/world/transport/sea/drawnRoute.js` (the check, the snap,
  the way sailed, a voyage on a drawn route); test/seaRoutes.test.js.
- `src/world/gen/terrain/reef.js`, `src/render/underseaDressing.js`, `src/render/reefMeshes.js`,
  `src/render/coverFigures.js`, `src/render/coverLod.js`, `src/sim/seaLife.js`: the reef.
- `src/world/gen/terrain/swarmPaint.js`, `src/render/swarms.js`: swarm regions.
- `src/sim/treeKinds.js`, `src/models/tree.js`, `src/models/vegetation.js`, `src/render/trees.js`:
  trees, bamboo, undergrowth.
- Tests: `test/terrainRebuild.test.js` and the other `test/terrain*.test.js`.

## Limits

- **Undo** in the Terrain mode is the editor's whole-scene stack, 60 steps (`editor.js`); strokes undo in
  place, other changes reload the scene.
- **Left to the next full rebuild** after an in-place stroke: the ground cover's tufts and mushrooms over a
  raised spot keep their height; the snow field's depth from snowfields.
- **Taken-over grounds**: what the generators placed by their own ground heights (trees, props at a fixed
  height) stays at that height when the ground under it is lowered or raised. Grounds coloured per column
  or per voxel come back approximately (up to 12 colours a material); columns of more than four layers
  are folded.
- The number keys reach only the first ten tools.
- **Sea routes**: a kept route's points cannot be dragged yet (draw it again under its name); the check reads the
  terrain's own water (a lake, its sea), not the sea of a world of places or another object's water; the terrain's
  rotation is not applied when a voyage reads it (as the road network). Not seen in the browser yet.
- The assistant reads what the route network makes at a waypoint with one tool, `waypointProps`, in the `terrain`
  group (2026-12-23, WP-M).
- **Structures on a path** (W2, W3, above): a reach has one level (no slope along it while it is held, no wave
  down the path when a gate opens); the levels show a voxel layer at a time. A pond as a path's reach does not pour
  into a yard (the waterWorks scene's pond and flushing gate stay the sheet's, props/water/reservoir). Not seen in
  the browser yet ([FEAT-235](../../plans/PLAN.md#feat-235): the checks are waiting).
- **Water paths:** an old channel filled again (a waypoint moved) takes the ground's height beyond its banks in a
  straight line across: a channel laid along a slope's foot or in a hollow comes back as a plain slope, and the
  vegetation it cleared stays cleared. The current has no lateral detail at the surface: the foam streaks run across the
  whole width, and the white water at a rock covers that whole stretch, not just the rock.
  The source's pond, lake or pump, and the mouth's area, are only recorded (the path's flow is its own `flow`).
  A pump draws no power yet.

## History

- [PLAN3 N](../../plans/history/plan3-m-az.md#phase-n--vegetation-in-the-terrain-editor): vegetation in the terrain editor.
- [PLAN3 AG](../../plans/history/plan3-m-az.md#phase-ag--the-terrain-mode): the Terrain mode.
- [PLAN3 CN](../../plans/history/plan3-ca-cz.md#phase-cn--the-terrain-mode-on-scenes-built-in-code): taking over grounds built in code.
- [PLAN3 CW](../../plans/history/plan3-ca-cz.md#phase-cw--the-terrain-editor-more-a-topographic-map-weather-areas-with-a-character-forests-grounds): the map, weather, character areas, forests, grounds.
- [PLAN3 DE](../../plans/history/plan3-da-dn.md#phase-de--clouds-by-the-weather-the-wind-on-the-map-bamboo): the wind on the map, bamboo.
- [PLAN3 DI](../../plans/history/plan3-da-dn.md#phase-di--open-points-and-logic-bugs-after-dh): a raised column added to, not lifted.
- [PLAN3 HG](../../plans/history/plan3-hg-ho.md#phase-hg--a-reef-painted-with-the-terrain-editor-reefpaint): the reef brush.
- [PLAN3 HM](../../plans/history/plan3-hg-ho.md#phase-hm--creatures-posed-through-their-rigs-not-code-creaturerigs): the swarm brush.
