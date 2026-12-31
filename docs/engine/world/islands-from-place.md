# An island group from its place, step by step

One command makes a whole island group into a region scene from open data: the land and the sea bed, the coast,
the cover, the towns with their houses and streets, the harbours with their piers and boats, the roads, and the boat
routes between the islands ([FEAT-474](../../plans/PLAN.md#feat-474), WP-GEOISLANDS, stage 1). It works like
[a person from a picture](../local-3d-generation.md#a-person-from-a-picture-step-by-step): every step is checked
(a PASS or FAIL line with its numbers), every step gets a 1280 × 720 picture from one map camera, and the pictures,
then a flight over the result, are numbered as one frame sequence for a movie. The [movie scene](movie-scene.md)
(FEAT-475) takes its scene on: the people from pictures, the library's objects, a storyline and groups, then play.

```
node scripts/islandsFromPlace.mjs                       the Falkland Islands (--preset falklands, the default)
node scripts/islandsFromPlace.mjs --preset fiji         western Viti Levu (Nadi, Lautoka, Port Denarau), the Mamanuca and Yasawa islands
node scripts/islandsFromPlace.mjs --preset scilly       the Isles of Scilly (small: a quick real run)
node scripts/islandsFromPlace.mjs --lat 49.93 --lon -6.31 --radius 9   any place (radius: half the square's side, km)
node scripts/islandsFromPlace.mjs --place "Isles of Scilly"            a name, looked up with Nominatim (one request)
node scripts/islandsFromPlace.mjs --mock                the stored made-up island group (offline)
   [--biome subpolar|tropical|temperate] [--no-shots] [--no-pictures] [--out <folder>] [--url <dev server>] [--browser <exe>]
```

The output goes to `bench/islands-from-place/<date-time>/`, which is gitignored: `step01-place.png` …
`step08-scene.png` (the maps), `step08-view-<name>.png` (the scene in the editor, when a browser runs),
`frames/flight-0001.png` …, `movie/frame-00001.png` … (each picture held 1.5 s at 24 fps, then the flight),
`islands.scene.json` and `project.json`, `attribution.txt` and `log.json`. The script prints the FFmpeg command that joins
the frames (you don't need FFmpeg to run it). `--no-shots` skips the browser: the maps are still drawn (they need no
browser), and the flight goes over the map. `--no-pictures` skips all pictures.

To open the scene: `?scene=/bench/islands-from-place/<run>/islands.scene.json&as=edit` on the dev server.

## The steps

| # | Step | What it does | Its checks |
|---|---|---|---|
| 1 | place | Turns a preset (`geoIslands.json presets`), a latitude and longitude with a radius, or a name (Nominatim) into bounds and a local frame: x east, z south, in metres from the middle (equirectangular) | the bounds are the right way round; the size is 1 to 400 km |
| 2 | heights | Fills a grid of the whole region (100 m apart, made coarser if needed so it stays under `grid.maxFarCells`) with heights from the terrain tiles at zoom 10. Sea depths are the tiles' bathymetry | some land, some sea, under 5 % unknown |
| 3 | osm | Gets OpenStreetMap data with the Overpass API: one light query over the region, cut into tiles no wider than 160 km (places, ferry routes, harbours, main roads, coastline, land cover, lakes). Then it picks the **focus areas** and runs one detailed query for each (buildings, all roads and paths, piers, quays, breakwaters, slipways) | a town, village or harbour exists; focus areas were picked |
| 4 | terrain | Lays out the places on one grid. In the focus tiles it reads the heights at zoom 13 and adds procedural detail on top. It paints the cover everywhere | there are places; every layer is complete and above the base; the detail stays within 6 m of the highest real ground; at least two cover classes |
| 5 | towns | Makes houses from the building footprints and fills settled places that have none. Lays the streets | houses placed; each one is a library file; streets laid |
| 6 | ports | Builds piers and quays as decks, breakwaters as rock ridges, and moors boats | a pier at each harbour; boats along it |
| 7 | routes | Makes the boat routes between the islands with a port stop at each end and a ferry line on each. The roads between the towns were laid in step 5 | every route passes the Route tool's `normalizeRoute`; boat routes exist when there are two islands; each line has two stops |
| 8 | scene | Writes the region scene, then (with a browser) opens it in the editor for the views and the flight | the start place is a zone; every layer reads back; the scene carries the attribution |

## The places: focus areas and far land

An island group is too big for one place at walking detail (the Falklands are about 265 × 160 km). So the region
is split into **focus areas** and **far places**, all on one grid, side by side, never overlapping (a world of
places, [region.md](region.md#seen-from-afar-the-camera-the-load-and-the-frame-feat-318-wp-region2)):

- **Focus areas**: a 2.4 km square around each town, village or hamlet (OSM `place`) and harbour. A harbour within
  1.8 km of a place joins that place's area. Places count 5 for a city, 4 a town, 2 a village or harbour, 1 a hamlet;
  the best 6 are kept. Each area is cut into **focus tiles** of 600 m (voxel 1 m, terrain base 10 m, layer cell 2 m):
  real heights from zoom-13 tiles, the procedural detail, houses, streets, piers and boats.
- **Far places**: the rest of the region as tiles of 16.2 km (27 focus tiles). Only tiles with land are kept. A far
  tile that holds focus tiles is cut into rectangles around them. Each has voxel 10 m and a layer cell of 100 m, with
  the far grid's heights, the cover, and the main roads (`streets.farClasses`). Their zone group `geoIslands` is listed
  in `farView.json groups`, so from a distance each is drawn as its far rung.

The sea's level is the world's 0. A place with sea has its terrain's `sea: true` and `level: 0`, its origin `base` m
under 0. In a place's voxels the sea bed is held to 9.5 m (`sea.maxDepth`) because the terrain's base holds no deeper;
the real bed, deeper, is drawn round the place you are in ([the far land and the sea bed](#the-far-land-and-the-sea-bed-wp-islands2)). A place with no sea
sits at its lowest ground. Each zone keeps `geo` (its kind, its rectangle in the region's frame, its datum, its
cell); the scene keeps `scene.geo` (the place, the bounds, the frame's corner, the sources).

## The far land and the sea bed (WP-ISLANDS2)

FEAT-474's later stages (round 516). The detail rises by the rung the place is drawn at:

| Rung | What you see | Its land | Its coast | Its sea bed |
|---|---|---|---|---|
| far rung (a place not built: from afar) | a heightfield, one mesh in its cover's colours | the place's heights at `farField.farN` (65) vertices along a far place's longer side, `focusN` (33) along a focus tile's | as its heights have it | the region's real bed round the place you are in; under the far rung a plate of the sea's colour just under the sea |
| a far place built (within `farView.json buildNear`) | voxels of 10 m, a layer of 100 m | the far grid's heights | OSM's coastline at its 100 m cell | 9.5 m in its voxels |
| a focus tile (round a town or harbour) | voxels of 1 m, a layer of 2 m, the procedural detail | the zoom-13 heights | OSM's coastline at its 2 m cell | 9.5 m in its voxels, eased into the real bed past its edge |

- **The far rung from the far land's heights** (`geoScene.js farField`, the zone's `proxy.field`; render/farView.js
  `farRung`, render/proxies.js `fieldMesh`): each place carries its own heightfield, its heights in the place's own frame
  (decimetres, run-length text), its cover class's colour at each vertex (an index into its palette), and its sea's
  level. From afar it is drawn instead of the flat plate: the hills of West Falkland, Viti Levu's ridges, at one draw and
  8 192 triangles a far place (2 048 a focus tile). Where the place has sea a plate of the sea's colour lies
  `farView.json farRung.fieldSea` (0.3 m) under the sea's level, under the sea drawn round you and, beyond it, as the
  water.
- **A sea bed deeper than the terrain's 10 m base** (`geoLand.js seaBedField`, the scene's `archipelago.field`;
  world/gen/terrain/archipelago.js): the voxels keep their 10 m base (a metre more of base is 27 MB of voxels in a focus
  tile, ten metres 200 MB in a far place: [limits](../known-limitations.md#an-island-group-from-its-place-feat-474)), and the
  region's real bed is drawn round the place you are in, out to `seaBed.extent` (8 km), as the island groups of the carrier
  and Fantasy scenes draw theirs: the sea takes its colour from its depth (clear over the shallows, deep blue over the
  deep). It is the far grid resampled at `seaBed.cell` (200 m; coarser for a big region, at most `maxCells` nodes). Off
  the coast it slopes: at most `shore` + `slope` × the distance to land (1 m + 0.35 m a metre), then it is bounded
  softly: as it is to `knee` (40 m), easing towards `maxDepth` (120 m) and never past it. Land in a place's box sinks
  `underPlace` (0.5 m) under the sea, because the place draws its own ground there; an islet the layout left out (no place
  over it) keeps its height and is drawn. Each focus tile with sea is a shelf (`archipelago.zones`): the bed rises to its
  voxel floor at its edge and slopes away, so no wall shows where the voxels end.
- **The coast from OSM's coastline, finer than the heights** (`geoLand.js coastSide`, `followCoast`; `geoIslands.json
  coast`): OSM draws `natural=coastline` with the land on its left. Each node within `coast.band` (24 m) of the line
  (a far place: 1.5 of its cells) gets its signed distance to it; a node on the land side under the sea is raised to
  0.4 m + 0.08 × its distance (at most 2.5 m), and one on the sea side over it sinks to 0.4 m + 0.15 × its distance under
  the sea (not where OSM marks land or a building). The focus tiles follow the line at their 2 m cell, so a cove or a
  point drawn finer than the zoom-13 heights (about 12 m) shows, and the beaches, cliffs and the cover's distance to the
  sea follow it. Step 4 counts the nodes it moved (`coastNodes`) and the sea bed's size and deepest point, and checks
  the bed is bounded.

## The far houses, the holes and the house files (WP-ISLANDS3)

FEAT-474's next stage (round 518). The houses rise in detail by the rung they are drawn at:

| Rung | Where | A house is |
|---|---|---|
| far rung (any place not built, and a far place even built) | the settlements outside the focus areas, and a focus tile seen from afar | a box of its walls (its levels × `farHouses.storeyH`, 2.8 m) and a gable of its roof (`farHouses.pitch`, 30°), one instanced mesh of walls and one of roofs a place, in the biome's colours (`farHouses.colours`: the Falklands' white and cream walls under red, green and blue tin roofs) |
| a focus tile built | round the towns and harbours | its own house file (`houseFiles`): its walls, storeys and roof from OSM, its windows, doors, rooms and furniture, with the file's own LODs (lod1, lod2) |

- **Houses at the far LOD** (`geoBuilt.js makeFarHouses`, `farHouseBox`; the zone's `proxy.houses`; render/farView.js
  `farRung`, render/proxies.js `farMesh`, `gableGeometry`): the region's light query has no buildings, so step 3 asks
  for the buildings round each settlement outside the focus areas (`geoOsm.js farQuery`, within `towns.radius` of it, at
  most `farHouses.queryPlaces` (24) settlements, the biggest first; `islandsFromPlace.mjs farSettlements`). Each footprint
  whose middle is in a far place becomes a box of its size and its levels (`building:levels`, else its `height`). A
  settled place in a far place with fewer than `towns.fillMin` footprints gets `farHouses.fill` houses (8 a hamlet, 40 a
  village, 160 a town) of `farHouses.size` (8 × 6 m, ±20 %) on a spiral round its middle, on dry land. At most
  `maxPerPlace` (3 000) a place. They are never objects: the far place's far rung draws them, two draws whatever their
  number (12 triangles a wall box, 8 a gable: 3 000 houses are 60 000 triangles). A focus tile's placed houses are in
  its far rung too, so a town shows from afar before its tile is built.
- **OSM's multipolygons with their holes** (`geoOsm.js osmFeatures`, `holeCount`; `geoFrame.js fillPolygon` with holes,
  `inPolygonHoles`): a relation's outer ways are joined into rings and each inner ring goes with the outer ring it lies
  in (`holes`). The land, the water and the cover leave the holes out: an island in a lake stays land (its ground at
  least `water.isleMin`, 0.3 m, over the lake's level, its cover painted, no water on it), a lake in a wood is not wood
  and not raised as dry land, a courtyard is not a building's floor. Lakes' cells are left unpainted in the layer, so
  the terrain's water area is what shows there (before, the cover's land was painted over the lake's water). Step 3
  counts the holes (`holes`), step 4 the lakes' islands kept (each place's `stats.isles`).
- **A house file per footprint** (`geoBuilt.js houseFileOf`, `houseFilePlan`; `islandsFromPlace.mjs writeHouseFiles`;
  `geoIslands.json houseFiles`): in the focus tiles a footprint of a house's kind whose oriented box, rounded to the
  metre, fits the house generator (4 to 14 × 3 to 12 m) gets the house generator's parameters
  (world/gen/building/houseParams.js): its storeys from `building:levels` (else its `height` less a roof's 2 m over
  2.8 m, else its kind's: a terrace 2, apartments 3), its roof's pitch from `roof:angle` or `roof:shape` (flat 10°,
  hipped 30°, gabled 35°, mansard 50° …), its roof from `roof:material` (slate and tiles: tiles; metal and tin: metal;
  wood and thatch: wood shingles), its walls from `building:material` (stone and brick: brick; timber: wood; plaster:
  concrete), its windows one every 3 m of its width; where OSM says nothing, the biome's (`houseFiles.biomes`: the
  Falklands timber under a 30° tin roof, Fiji concrete under a 20° iron roof, Scilly brick under 40° tiles). The same
  parameters are one file (`buildings/houses/house-<hash>`, the editor's House panel's id), so a street of like houses is
  one file placed many times. The most used `houseFiles.max` (40) are written by the house generator (each about a
  second) into the project's library with its index (`scripts/devObjects.mjs writeObject`, as the House panel saves);
  a `--mock` run writes them into its own folder (`house-files/`) and never into the project. A file already there is
  kept. The other footprints get the library's nearest house as before. Step 5 checks the files written and every
  house a library file, and the far houses placed where a settlement lies outside the focus areas.

## The terrain: real heights with procedural detail

In the focus tiles (`geoIslands.json detail`) the real heights stay as they are, and the detail is added on top.
The detail is at most 35 % of the local relief and never more than 6 m:

- **noise**: five octaves from 64 m, 1.6 m high (less on low ground);
- **ridges and gullies**: ridged noise (90 m, 2.4 m) on slopes steeper than 6°;
- **outcrops**: ground steeper than 28° is painted rock, with 1.2 m bumps;
- **cliffs**: sea within 14 m of land higher than 6 m is cut down to the sea bed;
- **beaches**: low (< 3 m), gentle (< 6°) ground within 60 m of the sea becomes sand, smoothed down to the water.
  This happens where a patch noise allows, or wherever OSM marks a beach;
- land that OSM covers (buildings, land cover) is raised to at least 0.6 m.

The detail is painted into each terrain's **layer** (world/gen/terrain/terrainLayer.js: `h`, `s`, `v`). This is the same layer
the Terrain mode's raise, paint and vegetation brushes write, so the land can be edited like any painted land.
Lakes (OSM `natural=water`) become the terrain's water areas, each at its own level.

## The cover by climate

The cover comes from OSM's land cover where OSM has it (`cover.osm`: woods, scrub, heath, grassland, fields,
beaches, rock, wetlands, mangroves, reefs, residential land). Elsewhere it comes from the biome's rules: the first rule
that matches the node's height, slope, distance to the sea, exposure to the prevailing wind, and a patch noise. Each
cover class is a surface plus a vegetation setting (models/vegetation.js). The sea bed is classed by depth and
distance from land.

| Biome | Chosen for | The cover |
|---|---|---|
| `subpolar` | the Falklands (and latitudes over 50°) | treeless: heath (diddle-dee, red berries) on exposed and higher ground, white grass, tussac by the shore, peat bog on flat ground, stone runs on mid slopes, rock, white sand beaches; kelp offshore, weed on the rocks |
| `tropical` | Fiji (and latitudes under 23.5°) | rainforest on windward slopes and high ground, dry grass in the lee, cane fields on flat inland ground, coconut palms along the coasts, mangroves on low sheltered shores, white sand; coral reefs, lagoons and sea grass in the shallows |
| `temperate` | the Isles of Scilly | heath on exposed ground, pasture and small fields, woods in the shelter, sandy coves; sea grass and kelp |

## Towns, ports and routes

- **Houses** (`towns`): each building footprint becomes an oriented box, whose long side is the house's width. OSM
  `building=*` chooses a house generator file, a village house file, or a library building. The library house closest
  in size is used when its area is within 0.6 to 1.6 of the footprint's. Otherwise the nearest one is placed as a
  library object scaled to fit (at most ×4). Churches, sheds, warehouses, garages and offices use the library's church,
  tiled shed, garage and office block, scaled. If a settled place has fewer than 6 buildings within its radius, houses
  are added along its roads: one every 16 m on both sides, 9 m back from the road, on dry ground no steeper than 14°.
  A footprint of a house's size gets its own house file instead ([the house files](#the-far-houses-the-holes-and-the-house-files-wp-islands3)).
  The most added is 8 for a hamlet, 40 for a village, 120 for a town, 300 for a city. A place with no road gets a
  spiral of houses around its middle instead.
- **Streets and roads** (`streets`): each OSM road is cut at the place edges, and each piece becomes a route of that
  place's terrain (the Route tool's record, with the class's width, lanes and surface). The network joins route ends
  that are within 12 m. A settled place with no road gets a straight road to the nearest place on the same land.
- **Ports** (`ports`): a pier or quay is a road route raised 1.6 m over the sea (a deck). A breakwater is a ridge of
  rock painted into the layer. Boats are moored every 14 m on both sides of a pier, over the water (the library's
  motorboat, rowboat, sailing dinghy and motor launch, in turn). A harbour with no pier gets one 60 m long, pointing to
  its deepest side.
- **Boat routes** (`routes`): OSM's `route=ferry` ways become sea routes (`kind: 'sea'`, world/transport/sea/drawnRoute.js)
  on the place where they start. A port stop goes at each end: the nearest harbour, or else the nearest place, within
  1.5 km. A ferry line runs every 120 minutes from 07:30 to 18:30. If OSM has no ferries, routes are made between
  harbours on different islands: the nearest pairs, joined so each island connects once, with straight legs that cross
  at most 8 % land and are at most 60 km long. The ferries are the service's (as in the region), not the voyages'.

## The data and its licences

No API keys are used. The script identifies itself with a generic client name and sends no personal data. It makes
one request at a time, with a pause between, and caches every answer in `bench/islands-from-place/cache/`. Real data
and everything made from it stay local and out of git.

- **Heights**: the [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) on the Registry of Open Data on AWS
  (Mapzen's terrarium encoding: height = R × 256 + G + B / 256 − 32768). Data: SRTM, GMTED2010, ETOPO1 with
  GEBCO-derived bathymetry, and others, with attribution as in
  [tilezen/joerd's attribution](https://github.com/tilezen/joerd/blob/master/docs/attribution.md). The sea bed comes
  from the same tiles.
- **OpenStreetMap** (ODbL) over the Overpass API. "© OpenStreetMap contributors" appears in `scene.attribution`, in the
  scene's description, in `attribution.txt`, and along the bottom of every picture and frame.
- **Nominatim** (only with `--place`): one request, following its usage policy.
- The **mock** (`test/fixtures/islandsFromPlace/mock-islands.json`) is a made-up island group, the Skerries, placed in
  open water. Its heights and OSM-like extract were written by hand. It contains no real data.

## The fly-through at the end (FEAT-478)

After the scene is written its start place gets the [fly-through of a city](../editor/films.md#the-fly-through-of-a-city-feat-478)
(its town's roads, houses and harbour; its parks' plans kept in each place as `zone.geo.parks`): filmed in the page and
played live while its frame rate is measured, or drawn over the map without a browser (frames/fly-0001.png …, after the
route's flight in the movie). Each pictured step's frame rate and the flight's go to fps.json beside the pictures,
compared with the last run ([the frame rate of a run](movie-scene.md#the-frame-rate-of-a-run-feat-477)).

## Files

- `scripts/islandsFromPlace.mjs`: the command, the network and cache, the terrain tiles, the library's footprints,
  the steps, the maps' camera, the editor's shots, the movie.
- `src/world/gen/geo/`: `geoFrame.js` (the frame, tiles, grids, noise, polygons and lines), `geoOsm.js` (the queries
  and features), `geoLand.js` (the layout, heights, detail, cover and layers; the coast from OSM's coastline and the
  region's sea bed), `geoBuilt.js` (towns, streets, ports, boat routes; the far houses and the house files per
  footprint), `geoScene.js` (the scene; each place's far rung field and houses and the scene's archipelago), `geoMap.js`
  (the maps).
- `src/world/gen/terrain/archipelago.js` (`spec.field`: the floor from a real field), `src/render/farView.js` (`farField`,
  the far rung with its field and its houses), `src/render/proxies.js` (`fieldMesh`, `gableGeometry`: the far houses'
  roofs).
- `src/files/rules/geoIslands.json`: every number.
- `test/geoIslands.test.js`: the mock end to end, plus the frame, presets, queries, cover rules, houses and layout.
- `test/geoIslands2.test.js` (WP-ISLANDS2, made-up fixtures): the coast's side and the heights following it, the bed's
  bound, the region's sea bed field and the archipelago's floor from it, the far rung's heightfield and its mesh.
- `test/geoIslands3.test.js` (WP-ISLANDS3, made-up fixtures): a multipolygon's holes read and filled, a lake with an
  island built as the engine's terrain, a footprint's house file and the files written to a made-up root, the far
  houses and the far rung's walls and gables.

## Limits

See [known limitations](../known-limitations.md#an-island-group-from-its-place-feat-474).
