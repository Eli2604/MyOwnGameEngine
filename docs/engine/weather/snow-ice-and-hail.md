# Seasons, snow, ice and hail

The seasons, snow falling, lying, melting and blowing, ice on the water, a cup of tea cooling in the cold,
and hail. The sky and the clock that drive them are in [the sky](sky-and-clouds.md).

History: [PLAN3 BQ](../../plans/history/plan3-ba-bz.md#phase-bq--hail),
[DK](../../plans/history/plan3-da-dn.md#phase-dk--skyvalley-a-steady-image-under-a-moving-camera-snow-lying-over-the-land-and-the-trees),
[DM](../../plans/history/plan3-da-dn.md#phase-dm--glass-and-hail-light-through-glass-shards-hail-as-ice-and-its-damage),
[FO](../../plans/history/plan3-fo-fz.md#phase-fo--the-round-5-look-problems-the-hands-at-the-aimed-pistol-water-on-the-land-the-terrain-showcase).

## Seasons and snow

**Use it**: Weather: "Season", "Snow lying (m)", "Sunshine", "Snowfall", "Thaw"; `&season=winter`,
`&snow=0.4`, `&thaw=1`. Files: `src/sim/snow.js`, `src/render/snow.js`, `src/render/edgeGround.js`.

- **The seasons**: spring, summer, autumn and winter each start from a typical day (temperature, humidity,
  sunshine; the leaves turn rust and gold in autumn, oaks keep brown leaves through the winter, the grass goes
  to straw); a season rebuilds the scene at that day's temperature.
- **Falling**: below freezing the precipitation is snow (sleet to +3 °C).
- **Lying**: snow lies as a height field (cells of at most 0.2 m) on whatever is open to the sky: the ground,
  the roofs of the church and the house, decks, ledges (under a tree less of it). It builds up as it falls
  (10 mm of water is ~10 cm of fresh snow) and settles over days.
- **Melting**: when the heat it gets outweighs what it loses: the sun (fresh snow sends ~85 % of it back, old
  and trodden snow less; the season's sun, through the clouds), the air over it (above freezing; below, it
  cools it), a fire's hot gas and radiation (a burner or a torch near it straight onto the snow), a hot surface
  under it; it loses heat to a clear sky. 334 kJ/kg, taken from the air. Its melt water soaks what lies under
  it (fuel under snow does not catch); off a roof's edge it drips: drops fall from the eaves onto the ground
  below, which gets the water.
- **Trodden**: a person (~13 kPa) packs fresh snow to ~400 kg/m³, a trail of footprints, lower and greyer; a
  dragon a broad groove; a blast clears it. Deep fresh snow slows you down in the walk-through.
- **Round the scene**: the other islands of the group turn white with it, and so does the land round a
  scene's box (render/edgeGround.js: its plane raised by the snow along the box's edge, so that it meets the
  snow inside). That land is a ring round the box, its footprint open (`edgeRing`).
- **On a slope** the snow lies on the ramps of the ground's terraces (sim/snow.js `groundRamps`, as
  render/mesher.js lays the drawn ground: from the next column a voxel lower to the next one a voxel higher),
  not on the voxel stairs.
- **Steam** is drawn only where the air cannot hold it (over its saturation): a fire's or a hose's steam, not
  the little the sea gives off over a whole scene.

### Snow lying over the land and the trees

sim/snow.js `spreadSnow`, `lieOf`; render/snow.js; render/trees.js.

- **Spread**: a terrain's snowfields and eternal snow are given a depth per voxel column; they are spread over
  the snow's cells with a soft edge: full to about 2.5 m inside the area's edge, then thinning in patches
  (value noise of a few metres and of a metre: tongues and islands, the ground between) to nothing some 7.5 m
  beyond, bilinear between the columns.
- **How much lies** and how much of what falls stays (`lie`): less on steep faces (from ~35°, a tenth at
  ~60°), and with a wind (over 2 m/s) less on the faces turned to it and more in their lee (± ~40 % on a 1:2
  slope; again as the wind turns). Under a crown the shelter is blurred over the columns round it, and it lies
  on the ground under a tree's boughs, not on them.
- **On the surface as drawn** (render/snow.js `drawBed`: the world's surface drawn from above into a height map
  now and then; eased back to the simulation's own bed where the two are more than three voxels apart): it
  follows a hill's smoothed top and a slope (the drawn ground lies ~0.7 m over the ramps there).
- **Its look**: the wind's ripples and its grain in the light near by (gone under a pixel), glints of single
  crystals catching the sun (each a facet of its own, seen from one place and not the next), the light through
  it to its shaded side, blue; thin at a patch's edge, greyer.
- **On the land itself** (rock, earth, sand, ice: render/snow.js `SNOW_LAND`) its quads are joined over steps
  of up to four voxels (a wall's edge of more than two is not: no curtain of snow down it), so a steep peak's
  terraces show no holes along their steps; higher steps of the ground in a second group cut by its slope
  ([up close](#snow-that-holds-up-close-feat-362)).
- **The trees carry it** (`TREE_SNOW_VERT`): where snow lies under a tree, the upper faces of its clumps and
  the tops of its boughs are white, the trunk and the crown's underside not; the grass and the ground cover
  under it are not drawn where it is deeper than a few centimetres (a few tips through it where thin).
- skyValley's west hill: eternal snow above a ragged snow line 6.5 m up, the cold zone's snow over it.

### Snow that holds up close (FEAT-362)

render/snowLook.js, render/snow.js, the car's nooks render/carWinter.js and sim/carWinter.js; every number in
src/files/rules/snow.json.

- **A close layer by the tier** (`preset.snowLook`: `detail`, `near`, `far`): a height (m) and its normal, each
  scale faded where it is under a few pixels and all of it from the tier's `near` to its `far` m: the grain
  (14 mm; coarser where it melts), the wind's ripples (38 cm), sastrugi (ridges cut along the wind, 2.4 m) and
  soft lumps and hollows (0.9 m; the hollows a little darker), a finer crystal octave on ultra. Past `far` a calm
  macro variation of its brightness and hue is left (23 m): no distance is a flat white.
- **Glints**: one crystal facet in ~70 lit (cells of ~17 mm, fixed in the world: no swim), seen from one place and
  not the next; clamped (`glint.max`) so one never blooms into a firefly the temporal AA smears; on ultra a second,
  finer facet. (The glints and the glow through it were in the shader since PLAN3 DK but never drawn: their block
  was looked for in three's unexpanded lights chunk. The chunk is now spelt out, and they are drawn after each sun
  and directional light.)
- **Light**: the sky's light on it (all the shade has) tinted blue (`light.shadowTint`): blue shadows; a soft glow
  through it to its shaded side; its direct light eased × 0.9 as the sun climbs from 35° to 70° (`light.highSun`:
  the far snow under a noon sun sat on the tone curve's shoulder, AAA-16 (1); snow-far's case).
- **Albedo**: fresh 0.88 (luminance; `albedo.freshLum` 0.8-0.9, never 1), packed 0.74, wet 0.69, dirty 0.48.
- **Wet where it melts**: sim/snow.js `S.wet` (0..1) rises while a cell melts and falls while it is frozen; drawn
  greyer, its grain coarser, glossier, its glints fewer.
- **Thin cover**: below 1 cm it lies in patches as before; below `cover.thin` (2.5 cm) the ground's rises and the
  grass's tufts show through in specks, the hollows holding it first.
- **Grey by traffic and roads**: packed snow (by feet and wheels: sim/groundMarks.js packs the field) and the cells
  round it (a blur of two cells) greyer, streaked; on and within 2.5 m of paved ground (`marks.paved`: concrete,
  stone, tiles, brick...) grey. A berm (`marks.rim`, at most 4 cm) where a print or a rut was pressed in, beside it.
- **Its own edge** (AAA-16 (2)): where its cover ends (water, the sea, a cleared road's edge), the mesh runs half a
  cell on over the next cells (stood on their neighbours' bed, their depth below 0), so the edge is where the depth
  crosses 0: smooth across the cells, not their squares. The ground's steps over the joins above (up to
  `edge.joinVoxels`, 8) are joined in a second group, cut where steeper than 62°: where the drawn ground is a slope
  the slit along a step is closed, where it is a cliff its edge follows the slope's line.
- **The car's nooks** (AAA-16 (5)): the cowl at the windscreen's foot catches 1.6 × the snow falling on it (the
  screen sheds into it) and melts with the bonnet; its cushion (a wedge, deepest against the glass) also shows the
  snow the wipers pile at park on the screen's foot row (sim/carWipers.js); each wheel arch of a shaped car packs
  with what its tyres throw up driving through snow (× speed × the snow under it, at most 6 cm) and melts in a thaw;
  drawn as an arc over the tyre, pressed in towards it. `brushSnow(c, 'cowl' | 'arches')`.
- **The second texture** (uSnow2, RGBA float a cell: wet, dirt, berm, the edge's depth) is filled with the field's
  copy (a few times a second at most); the roads' reach and the edge cells when it is laid out again.

| Tier | Close layer | Near / far (m) | Cost (a snow pixel) |
| --- | --- | --- | --- |
| ultra | 3: grain, ripples, sastrugi, lumps, a finer octave, two facets' glints | 45 / 260 | ~16 value-noise taps × 3 (the normal's differences) + ~12 |
| high | 2: grain, ripples, sastrugi, lumps, glints | 30 / 180 | ~13 × 3 + ~12 |
| medium | 1: grain, ripples | 18 / 110 | ~8 × 3 + ~10 |
| low | 1 | 10 / 60 | as medium (most of the screen past far: the macro only) |
| lowest | 0: the old relief, no glints | — | ~5 × 3 + ~8 |

The CPU side: the second texture's fill, O(cells) a copy (two box-blur passes and the berms), and the roads' distance
and the edge cells once when the field is laid out. The programs: two snow programs (the main group and the steep
one) per detail level; no other material's key changes. The WebGPU path's snow (render/tslLook.js) does not have
the close layer yet (left).

### Snow blown by the wind

sim/snowDrift.js, sim/windShelter.js, render/snowDrift.js. As the sand is ([the beach](sea-and-shore.md#wind-blown-sand)):
once a second over the snow field.

- *What moves*: loose, dry, cold snow. The threshold friction speed (Li & Pomeroy) ~0.15 m/s for fresh powder
  (~5 m/s at 2 m), ~0.5 m/s settled (350 kg/m³); a crust, wind slab or trodden snow (≥ 400 kg/m³) holds, and so
  does wet snow (its surface at 0 °C with the air over +1.5 °C). The surface is colder than the air after a
  clear night (~3 K under a clear sky), so a frosty dawn's powder blows with the air just above freezing.
- *The wind at the surface*: the weather's at 2 m with its gusts, in the lee of what stands upwind
  (sim/windShelter.js: a wall, a car, a fence, a tree, a drift's crest: 0.15 of it right behind, back to the
  open wind over ~10 heights) and sped up over what rises into it (a crest, a windward slope: scoured);
  z0 ≈ 0.2 mm.
- *The flux*: the saltation (Pomeroy & Gray) or, in a strong wind, the whole of it with what is lifted into
  suspension (Tabler: ∝ U10^3.8): ~0.05 kg/m/s at 10 m/s, ~0.17 at 14.
- *Carried* in one sweep from the upwind edge: what is in the air over a cell relaxes towards what the wind
  there can carry over ~1.5 m: where the wind slackens it lays down a drift (wind-packed, 300 kg/m³), where it
  speeds up it scours. Against what stands more than ~0.35 m over the snow it piles up in front; half of what
  is in the air goes over and comes down in its lee; off an edge a third stays on the lip (a cornice); a parked
  car catches some on its roof, bonnet and boot; a car driving packs its tracks (they no longer blow). Over a
  cleared road beside a field the snow carries on and part of it settles (less carried over bare ground): the
  winter pass's road gets snow blown onto it in the gusts.

**Drawn** near the camera (render/snowDrift.js; tier `snowDrift`: 4 000 / 3 000 / 1 500 / 600 / none puffs): a
ground blizzard of faint soft puffs skimming a hand's breadth over the snow where it moves, hopping downwind,
and spindrift lifted off the crests a metre or two, swirling and thinning.

**The falling flakes** (render/rain.js, render/softPoints.js) are round and soft, no more than ~14 px across
however near, carried by the wind where they are, integrated frame by frame (a gust eased in), slowed in the
lee of what stands and wheeling in its eddy, the air's own where it is stirred (a hose, a rotor's downwash, a
fire's draught); the rain falls straighter in the lee.

## Ice on the water

**Use it**: Weather: "Ice on the water (m)", "Ice forms / melts faster (×)", "Hard frost", "Watch it freeze";
`&frost=1`, `&freeze=1`, `&ice=0.08`. Files: `src/sim/ice.js`, `src/render/ice.js`.

- **Where**: below freezing the ponds, the canal and the sheltered sea (inlets and a belt along the shore, not
  the open sea, whose swell breaks it up; salt water freezes at −1.8 °C) freeze over.
- **Forming**: open water loses heat to the cold air (more in a wind) and to a clear sky, and a skin forms,
  first along the banks; it then thickens from below as the heat gets out through it: at −10 °C a couple of
  millimetres the first hour, ~4–5 cm in a day (Lebedev: ~1.3·FDD^0.58 cm), as fast as real ice, so there is a
  speed-up to watch it happen. Open water skins over again in the cold.
- **Melting**: from the top in a thaw, in the sun (bare ice keeps about half of it) and in a fire's heat, and
  from below where the water under it is warmer (lava running into the canal).
- **Its look**: a first skin is clear and dark, thicker ice greys and whitens, with cracks and bubbles in it;
  snow lies on it once it is ~3 cm thick; under it the sea is still (no waves).
- **Its load** by Gold's rule (P = A·h², A ≈ 4 kg/cm²): ~5 cm bears a firefighter in full gear only just (it
  creaks and cracks under you, and gives sooner when you walk than when you stand), 10 cm is safe, thinner
  breaks at once and you are in ice-cold water (it hurts; swim to the edge and haul yourself out onto it). The
  guards walk over it where it bears them well (~8 cm); a dragon needs ~30 cm, on thinner ice it breaks
  through. A grenade blasts a hole in it.

## A cup of tea

Where: the *Tea on the veranda* place of the tea house garden (a mild autumn day), and the lake island in the
carrier scene (a frost: a boat from the islet). Files: `public/library/models/teaCup.json`, `src/sim/tea.js`,
`src/render/tea.js`.

- A porcelain cup on its saucer, far smaller than the voxels, so it is drawn and its heat is kept on its own:
  the tea and the cup as one lump (~1.3 kJ/K for 250 ml).
- It loses heat by convection from its side and its open top (natural, or forced by the wind, whichever is
  more), by radiation, and by evaporation, which is most of it while it is hot (by the heat/mass-transfer
  analogy from the convection, driven by the vapour density at the surface over that in the air). 250 ml at
  85 °C in a room is ~60 °C after a quarter of an hour, and a few grams have gone into the air; in a frost with
  a breeze it cools faster, holds at 0 °C while it freezes (334 kJ/kg) and then the ice cools on.
- Its steam is that vapour condensing as it mixes into the colder air over the cup (the same mixing line as a
  breath): a thin mist in a warm room once it has cooled a little, thick wisps in a frost. As it cools it gives
  off less and the steam thins out; close by, a small label shows how hot it is (it cools ~3 K a minute at
  first in the frost: speed up time to see it go). The heat it gives off warms the air; a fire nearby warms it.
- Where the table under it burns away it falls (and breaks if it falls far); a blast breaks it.
- The place round it: a small island (the island model with its pond made into a lake: `pondX`, `pondZ`,
  `pondRadius`, `pondRadiusZ`, `pondDepth`), the lake open (in the carrier's cold snap frozen over, 10 cm: it
  bears you), a veranda on the shore (library buildings/veranda, models/buildingFile.js), a couch with a plaid
  (library/models/couch.json), a side table with a book and a candle (library/models/sideTable.json); in the carrier scene it has a
  cold snap of its own (the zone's weather).

## Hail

**Use it**: the weather's **`hail`** (mm/h of water falling as ice, next to `rain`) and **`hailSize`** (the
stones' diameter in mm: 5 a pea, 25 a grape, 45–50 a golf ball, 65 a tennis ball, 100 a grapefruit); a weather
zone can have its own of both (library/models/weatherZone.json). Weather › Presets: *Hail shower* (8 mm), *Hailstorm*
(golf balls), *Stop the hail*; `&hail=20&hailsize=50` in the address. Hail turns the sky's clouds to a storm's
(sim/clouds.js 'auto') and darkens the sun. Showcase: `?scenario=hailstorm` (cars, a greenhouse, a tiled shed,
trees, three men, crows and rabbits, a concrete wall that does not care); test/hail.test.js. Files:
`src/sim/hail.js`, `src/render/hail.js`, `src/render/hailDents.js`.

- **The stones** (sim/ballistics.js `hailstone`): ice (900 kg/m³) falling at its terminal velocity
  v = √(4 g D ρ_ice / (3 C_d ρ_air)): 9 m/s for 5 mm (0.002 J), 20 m/s for 25 mm (1.5 J), 27–29 m/s for a golf
  ball (16–24 J), 33 m/s for a tennis ball (69 J), 40 m/s for 10 cm (385 J). They slant in the wind (sideways
  by the wind over their terminal speed).
- **What a stone does** (`hailStrike`, by the ballistic classes): a blunt projectile, so below a stuff's
  threshold it only bounces (its share of speed by the class's `keep`; turf and soil take it with a thud);
  above it: glass breaks (~5 J: a golf ball breaks a pane, a grape-sized stone does not), roof tiles and slates
  crack (~10 J), plaster and ceiling board, a car's skin dents (~8 J), thin wood splits by what is over ~12 J
  (its voxel's crack builds: ~600 J a plank), leaves, needles, twigs and the blades of grass and crops are
  shredded (from ~0.3 J); brick, concrete and stone are not hurt by any hail (it bursts into ice on them).
- **Statistical, not a body per stone**: every 0.25 s the stones falling on the place in that time are drawn
  (Poisson: rate / the stone's mass × the area); those that can hurt something (over 0.3 J) are thrown at
  random columns, at most 400 a tick (above that each stands for that many: its chance raised to the power,
  its crack multiplied). Each falls down its column to the first thing in its way: a crown (a leaf voxel
  stripped; half go on through), a pane, a tile, a plank, a car, the ground. Pellets too small to hurt are only
  counted for what lies.
- **It lies and melts**: its mass goes into the snow field (sim/snow.js) as a layer of ice pellets at
  650 kg/m³, white on the ground and the roofs, and melts by the snow's own heat balance: a few millimetres at
  18 °C under a watery sun are gone within the hour; at 3 °C they stay.
- **Cars** (parked: their voxels; on the move: their footprint): dents (`c.hailDents`, `c.dents` in the car's
  frame), the windscreen crazed by a stone over ~20 J and shattered over ~120 J (sim/crashGlass.js
  `hailOnWindscreen`: the crash's own 'burst' and 'shattered' panes).
- **People** under the open sky (no solid roof within 12 m over their heads; a crown is no roof) are struck on
  the head and shoulders (~0.15 m²; a quarter of the stone's energy as harm, less with a helmet); with stones of
  20 mm and over they run for the nearest place under a roof (well under it, not at the eaves: e.hailShelter,
  the AI's flee, ai/enemies.js) and stay there while it falls; you are struck too ('Hailstones – head!':
  WEAPONS.hail × the stone's energy).
- **Animals**: struck by their back's area (a crow ~0.03 m², a tiger ~0.7): a golf ball kills a crow or a
  rabbit in a few strikes (a bird in the air falls), a tiger hardly notices.

### Hail drawn and heard

- **The stones** (render/hail.js): white ice balls round the eye (14 m), milky with a clear, darker rim and a
  little lumpy; their sizes spread under the storm's (D = hailSize × 0.25 … 1, most of them smaller: as many
  as keep the hail's mass, so a golf-ball storm is a few big stones among many small ones), each at its own
  terminal velocity (a 10 mm pellet 14 m/s, a 50 mm stone 30 m/s), drawn out only a little by its speed (a
  ball, not a streak). Off a hard face (concrete, paving, tiles, a car's steel and glass, planks) a stone
  bounces back up with half its speed and skitters on; off turf a little; in the leaves it stops. Then it lies
  (in a sward between the blades, low), gathering while it hails: white on the ground, the roofs and the cars,
  melting by the air's warmth (its radius down 0.01 mm a second per °C, more in the sun: a golf ball at 22 °C
  in about two minutes, a pellet in seconds), the oldest making way for the falling. At most the tier's `hail`
  (render/quality.js: 5,000 ultra, 3,500 high, 2,200 medium, 1,200 low, 600 lowest), one draw call. What a
  stone broke or burst: the impact effects (render/impactFx.js: ice shards, the tile's chips and dust, glass,
  splinters).
- **Its damage**: a car's dents (`c.dents`, each where it struck, in the car's frame) as a height map over its
  plan (render/hailDents.js: 256 × 128 texels, each dent a smooth bowl, a golf ball's ~7 mm deep and 14 cm
  across), the paint's normal and its clear coat's tilted by the map's slope on what faces up (the roof, the
  bonnet, the boot), plain in its reflections; laid on when a dent is added. A windscreen struck over ~20 J
  stars and crazes (sim/crashGlass.js), as in a crash. A tile cracked, a pane chipped and not broken: a starred
  crack drawn where it struck (a `crack` decal on the roof's slope: dark on the tiles, light in the glass;
  render/blood.js); a tile or a pane broken goes, its voxels falling (the boards under a tile show), the impact
  effects' fragments.
- **Heard** (audio/sound.js `updateHail`, audio/physics.js `hailKnock`): the stones within ~7 m, each a knock
  of what it strikes there: sheet metal pings and drums, tiles click, glass tinks, wood knocks, turf thuds,
  leaves rustle (louder and lower the bigger the stone); under a roof it is the roof drumming. A pane or a tile
  breaking is the strike's own sound.

### Costs

Node, on a shared machine: 2–6 ms a tick (0.25 s) on the hailstorm yard (most of it the people's search for a
roof every 4 s), ~10–25 ms a simulated second; pellets (no stones thrown) ~0.1 ms a tick. Drawn: ~0.7 ms a
frame in node at 2,500 stones; ~1,000 stones round the eye 0.3 ms a frame. The snow field it lies in is laid
out again at most every 2 s while the hail strips the crowns.

## Limits

- Hail: a stone is thrown down a column (slanted by the wind), so it strikes the tops of things rather than
  being driven onto walls and windows. The AI's roof search is a straight scan (it may pick a roof behind a wall it cannot reach); a man under
  a crown counts as out in the open.
- Weather zones change rain, hail, fog, wind and temperature; the air grid itself keeps the world's wind (a
  zone's wind acts on trees and litter only).
