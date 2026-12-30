# The world: places, models, terrain and the built worlds

How a world is laid out and what is in the big worlds. Each page says what a part does, how to use it, its files and
its limits; the history is in [PLAN3](../../plans/PLAN3.md) and git.

| Page | What it covers |
|---|---|
| [places-and-zones.md](places-and-zones.md) | Zones, a world of places, areas side by side (crossing, made ahead, drawn as if close, neighbours that run), the place round an indoor place, the scene file's keys |
| [models.md](models.md) | The parameterised models and their parameters, shapes and effective density, objects of objects, [models read from their files](models.md#models-from-their-files-primmodel) (primModel: what is converted and what is not), adding a model |
| [terrain-and-vegetation.md](terrain-and-vegetation.md) | The terrain model (areas, surfaces, characters, geothermal, a taken-over ground), the forest floor (ground cover, webs in the trees), trees close up |
| [carrier-world.md](carrier-world.md) | The carrier's world: the lake house and its neighbours, the laundry, the carrier and its server room, the island and the catacombs, scanned objects, the camp island (its pieces as library files), the drone operations desk |
| [fantasy-world.md](fantasy-world.md) | The Fantasy world: the temple, the sea colossus, the docks and the shipyard, the castle's court and approach, the great hall and the king's feast |
| [transport.md](transport.md) | Routes, stations and services: the one route record of every transport kind (rail, road, sea, air), stations on a route, lines and schedules, the service that runs trains, buses, trams, metros, ferries and (later) flights |
| [port-city.md](port-city.md) | The Port city world: the harbour and its container terminal, the highway, the city (layout, buildings, insides), the climbing gym, the railway to Eastgate |
| [modular-kit.md](modular-kit.md) | The modular kit (stone wall, corner, trim, window, floor sharing one tiling look, snapped to a grid) and vertex paint: each placed copy's moss, dirt, damp and soot painted with the brush or set by rules (FEAT-367) |
| [region.md](region.md) | The region scene: three cities with their airports, stations and harbours along a coast, linked by flights, trains, buses, roads and a ferry; the travellers in and out of the airports |
| [islands-from-place.md](islands-from-place.md) | An island group from its place on Earth in one go (FEAT-474): `scripts/islandsFromPlace.mjs` with the Falklands, Fiji, the Isles of Scilly or any latitude and longitude; open heights and OpenStreetMap, procedural terrain detail and cover by climate, houses from footprints, streets, piers, boats and ferry routes, as a region scene, shot step by step for a movie |
| [movie-scene.md](movie-scene.md) | The movie scene from the islands and the people made from pictures (FEAT-475): `scripts/movieScene.mjs` places the people and the library's objects, adds a storyline, townsfolk, a garrison with its camp and patrol, raiders and animals by the climate, sets the walk-in at the harbour and prints the link to drop in and play |

## Known limits

Each page ends with its own **Limits**: [places](places-and-zones.md#limits), [terrain and vegetation](terrain-and-vegetation.md#limits),
[the Fantasy world](fantasy-world.md#limits), [the Port city](port-city.md#limits), [an island group from its place](../known-limitations.md#an-island-group-from-its-place-feat-474), [a movie scene](../known-limitations.md#a-movie-scene-from-the-islands-and-the-people-feat-475). The ones to act on are also items in
[the plan](../../plans/PLAN.md#area-world).

Related: the weather, sky and water of these worlds in [weather-sky-water.md](../weather-sky-water.md); how they are
drawn and what they cost in [performance-and-rendering.md](../performance-and-rendering.md); the editor's Edit world
and Terrain modes, the route network and the brushes in [editor-and-tools.md](../editor-and-tools.md); the people in
[people-and-ai.md](../people-and-ai.md); vehicles, ships and trains in [vehicles.md](../vehicles.md).
