# Weather, sky and water

The sky by date and time, the seasons, snow and ice, trees in the wind, lightning, the waterfall, the river and its mill, the volcano, the sea and storms, sea life (plants, fish schools, sharks, octopuses; the dolphins and whales are in [the creatures](walk-through-and-creatures.md#dolphins-and-whales)), the beach and wind-blown sand, waves breaking on what stands in the sea and their spray, and the reflection and refraction of water's surface. The weather panel itself is in [the editor and tools](editor-and-tools.md#using-it).

## The sky, the seasons, snow and ice

**The time of day and the date** (Weather › Sky: date, time of day, sun and moon; the same in
Edit world; `&time=hh:mm&day=N&clock=running&timeSpeed=60&lat=…`; sim/sky.js, render/sky.js):
outdoors the sun and the moon stand where they would for the date, the time and the place on
the Earth (latitude, longitude, time zone; by default 51.5° N on Greenwich time): the sun by
Meeus' chapter 25 (~1"; its elevation within ~0.1° of NOAA's, sunrise and sunset within a minute
or two), the moon by his chapter 47 (ELP-2000/82's main terms, ~10") seen from the ground (its
parallax), both with the nutation and ΔT, the moon's phase from where the two stand.
The sunlight and its shadows come from the sun (golden low down, orange at the horizon), by
night from the moon (as bright as its phase); the sky goes from day blue through the golden
hour, the sunset's red round the sun, the civil and nautical twilight to a dark blue night
with stars and the moon's disc lit on the sun's side, its face drawn (render/sky.js `moonAlbedo`: the
maria where they are, Imbrium, Serenitatis, Tranquillitatis, Crisium, Procellarum and the rest, the
highlands mottled with small craters, Tycho's and Copernicus's rays; at every phase and in the
Earth's shadow: the blood moon was a plain red disc). The sky's light and the eye's adaptation
dim the night but never so far that you cannot see; fires, torches and candles stand out.
The fog, the sea's and the ponds' mirror and the glitter on the water follow (the moon's at
night). The sun on the ground follows its height (Haurwitz's clear-sky curve through the
clouds): it melts the snow and the ice; by night a clear sky cools them (frost) and the air
at the ground is nearer its dew point (dew; dead fuels take up a little water). The clock is
fixed (planned) or running from its start (× a time speed: 60 is a minute a second, with the
simulation's own time speed on top); running, the air is warmer in the afternoon and cooler
before dawn. With "Season follows the date" the leaves and the grass follow the date. Without
a date set a scene stands on its season's typical day; the carrier's world on 28 August at
09:48 (its old south-eastern late-morning sun). Indoors and underground nothing changes (their
own light), though the church's stained glass takes the sun's direction when the place is built.

**Seasons and snow** (Weather: "Season", "Snow lying (m)", "Sunshine", "Snowfall", "Thaw";
`&season=winter`, `&snow=0.4`, `&thaw=1`; sim/snow.js, render/snow.js): spring, summer, autumn
and winter each start from a typical day (temperature, humidity, sunshine; the leaves turn
rust and gold in autumn, oaks keep brown leaves through the winter, the grass goes to straw);
a season rebuilds the scene at that day's temperature. Below freezing the precipitation is
snow (sleet to +3 °C). Snow lies as a height field (cells of at most 0.2 m) on whatever is
open to the sky: the ground, the roofs of the church and the house, decks, ledges (under a
tree less of it). It builds up as it falls (10 mm of water is ~10 cm of fresh snow), settles
over days, and melts when the heat it gets outweighs what it loses: the sun (fresh snow sends
~85% of it back, old and trodden snow less; the season's sun, through the clouds), the air
over it (above freezing; below, it cools it), a fire's hot gas and radiation (a burner or a
torch near it straight onto the snow), a hot surface under it; it loses heat to a clear sky.
334 kJ/kg, taken from the air. Its melt water soaks what lies under it (fuel under snow does
not catch); off a roof's edge it drips: drops fall from the eaves onto the ground below, which
gets the water. Feet press it down: a person (~13 kPa) packs fresh snow to ~400 kg/m³, a
trail of footprints, lower and greyer; a dragon a broad groove; a blast clears it. Deep fresh
snow slows you down in the walk-through. The other islands of the group turn white with it, and
so does the land round a scene's box (render/edgeGround.js: its plane raised by the snow along the
box's edge, so that it meets the snow inside). That land is a ring round the box, its footprint
open (`edgeRing`): a plane through the box, raised so, lay over everything lower inside it (the
winter pass's whole road and bridge deck were drawn as that snow, its gully hidden).
Steam is drawn only where the air cannot hold it (over its saturation): a fire's or a hose's
steam, not the little the sea gives off over a whole scene.

Over a gentle slope the snow lies on the ramps of the ground's terraces (sim/snow.js
`groundRamps`, as render/mesher.js lays the drawn ground: from the next column a voxel lower to the
next one a voxel higher), not on the voxel stairs: a staircase of snow lit on its treads and dark on
its risers drew dark bands across the winter pass's fields in the low sun.

**Snow lying over the land and the trees** (PLAN3 DK; sim/snow.js `spreadSnow`, `lieOf`; render/snow.js;
render/trees.js): a terrain's snowfields and eternal snow are given a depth per voxel column; they are
spread over the snow's cells with a soft edge: full to about 2.5 m inside the area's edge, then thinning
in patches (value noise of a few metres and of a metre: tongues and islands, the ground between) to
nothing some 7.5 m beyond, bilinear between the columns. It lay column by column before: metre
squares, the area's outline in steps, as sharp as a map's. How much lies, and how much of what falls
stays (`lie`): less on steep faces (from ~35°, a tenth at ~60°), and with a wind (over 2 m/s) less on
the faces turned to it and more in their lee (± ~40 % on a 1:2 slope; again as the wind turns). Under
a crown the shelter is blurred over the columns round it (it was a mosaic of metre squares), and it
lies on the ground under a tree's boughs, not on them (a sheet of it lay over the crown in the air).
It stands on the surface as drawn (render/snow.js `drawBed`: the world's surface drawn from above
into a height map now and then; eased back to the simulation's own bed where the two are more than
three voxels apart): on a hill's smoothed top it no longer stands a metre over the ground with its
edge in the air, nor sinks into a slope (the drawn ground lies ~0.7 m over the ramps there). Its look: the
wind's ripples and its grain in the light near by (gone under a pixel), glints of single crystals
catching the sun (each a facet of its own, seen from one place and not the next), the light through
it to its shaded side, blue; thin at a patch's edge, greyer. On the land itself (rock, earth, sand, ice:
render/snow.js `SNOW_LAND`, PLAN3 FO) its quads are joined over steps of up to four voxels (a wall's edge of
more than two is not: no curtain of snow down it): a steep peak's terraces had left rows of diamond holes in
it along its steps, the rock showing through (the Terrain CW showcase's "dotted band"). The trees over it carry it
(`TREE_SNOW_VERT`): where snow lies under a tree, the upper faces of its clumps and the tops of its
boughs are white, the trunk and the crown's underside not; the grass and the ground cover under it
are not drawn where it is deeper than a few centimetres (a few tips through it where thin). skyValley's
west hill: eternal snow above a ragged snow line 6.5 m up, the cold zone's snow over it.

**Snow blown by the wind** (sim/snowDrift.js, sim/windShelter.js, render/snowDrift.js), as the
sand is: once a second over the snow field,

- *what moves*: loose, dry, cold snow. The threshold friction speed (Li & Pomeroy) ~0.15 m/s for
  fresh powder (~5 m/s at 2 m), ~0.5 m/s settled (350 kg/m³); a crust, wind slab or trodden snow
  (≥ 400 kg/m³) holds, and so does wet snow (its surface at 0 °C with the air over +1.5 °C). The
  surface is colder than the air after a clear night (~3 K under a clear sky), so a frosty dawn's
  powder blows with the air just above freezing;
- *the wind at the surface*: the weather's at 2 m with its gusts, in the lee of what stands
  upwind (sim/windShelter.js: a wall, a car, a fence, a tree, a drift's crest: 0.15 of it right
  behind, back to the open wind over ~10 heights) and sped up over what rises into it (a crest, a
  windward slope: scoured); z0 ≈ 0.2 mm;
- *the flux*: the saltation (Pomeroy & Gray) or, in a strong wind, the whole of it with what is
  lifted into suspension (Tabler: ∝ U10^3.8): ~0.05 kg/m/s at 10 m/s, ~0.17 at 14;
- *carried* in one sweep from the upwind edge: what is in the air over a cell relaxes towards what
  the wind there can carry over ~1.5 m: where the wind slackens it lays down a drift (wind-packed,
  300 kg/m³), where it speeds up it scours. Against what stands more than ~0.35 m over the snow it
  piles up in front; half of what is in the air goes over and comes down in its lee; off an edge a
  third stays on the lip (a cornice); a parked car catches some on its roof, bonnet and boot; a car
  driving packs its tracks (they no longer blow). Over a cleared road beside a field the snow
  carries on and part of it settles (less carried over bare ground): the winter pass's road gets
  snow blown onto it in the gusts.

Drawn near the camera (render/snowDrift.js; tier `snowDrift`: 4 000 / 3 000 / 1 500 / 600 / none
puffs): a ground blizzard of faint soft puffs skimming a hand's breadth over the snow where it
moves, hopping downwind, and spindrift lifted off the crests a metre or two, swirling and thinning.
The falling flakes (render/rain.js) are round and soft, no more than ~14 px across however near
(render/softPoints.js: by the lens they were large soft squares), carried by the wind where they are, integrated frame by
frame (a gust eased in: their drift had been the wind × the time they had fallen, so a gust moved
every flake in the sky at once), slowed in the lee of what stands and wheeling in its eddy, the
air's own where it is stirred (a hose, a rotor's downwash, a fire's draught); the rain falls
straighter in the lee.

**Ice on the water** (Weather: "Ice on the water (m)", "Ice forms / melts faster (×)", "Hard
frost", "Watch it freeze"; `&frost=1`, `&freeze=1`, `&ice=0.08`; sim/ice.js, render/ice.js): below
freezing the ponds, the canal and the sheltered sea (inlets and a belt along the shore, not the
open sea, whose swell breaks it up; salt water freezes at −1.8 °C) freeze over. Open water loses
heat to the cold air (more in a wind) and to a clear sky, and a skin forms, first along the
banks; it then thickens from below as the heat gets out through it: at −10 °C a couple of
millimetres the first hour, ~4-5 cm in a day (Lebedev: ~1.3·FDD^0.58 cm), as fast as real ice,
so there is a speed-up to watch it happen. It melts from the top in a thaw, in the sun (bare
ice keeps about half of it) and in a fire's heat, and from below where the water under it is
warmer (lava running into the canal). A first skin is clear and dark, thicker ice greys and
whitens, with cracks and bubbles in it; snow lies on it once it is ~3 cm thick; under it the
sea is still (no waves). It bears a load by Gold's rule (P = A·h², A ≈ 4 kg/cm²): ~5 cm bears a
firefighter in full gear only just (it creaks and cracks under you, and gives sooner when you
walk than when you stand), 10 cm is safe, thinner breaks at once and you are in ice-cold water
(it hurts; swim to the edge and haul yourself out onto it). The guards walk over it where it
bears them well (~8 cm); a dragon needs ~30 cm, on thinner ice it breaks through. A grenade
blasts a hole in it. Open water skins over again in the cold.

**A cup of tea** (the *Tea on the veranda* place of the tea house garden, on a mild autumn day,
and the lake island in the carrier scene, in a frost: a boat from the islet; models/teaCup.js, sim/tea.js, render/tea.js): a porcelain cup on
its saucer, far smaller than the voxels, so it is drawn and its heat is kept on its own: the tea
and the cup as one lump (~1.3 kJ/K for 250 ml). It loses heat by convection from its side and
its open top (natural, or forced by the wind, whichever is more), by radiation, and by
evaporation, which is most of it while it is hot (by the heat/mass-transfer analogy from the
convection, driven by the vapour density at the surface over that in the air). 250 ml at 85 °C
in a room is ~60 °C after a quarter of an hour, and a few grams have gone into the air; in a
frost with a breeze it cools faster, holds at 0 °C while it freezes (334 kJ/kg) and then the
ice cools on. Its steam is that vapour condensing as it mixes into the colder air over the
cup (the same mixing line as a breath): a thin mist in a warm room once it has cooled a
little, thick wisps in a frost. As it cools it gives off less and the steam thins out; close by, a small label
shows how hot it is (it cools ~3 K a minute at first in the frost: speed up time to see it go). The heat it gives off warms the air; a fire nearby warms it.
Where the table under it burns away it falls (and breaks if it falls far); a blast breaks it.
The place round it: a small island (the island model with its pond made into a lake: `pondX`,
`pondZ`, `pondRadius`, `pondRadiusZ`, `pondDepth`), the lake open (in the carrier's cold
snap frozen over, 10 cm: it bears you), a veranda on the shore (library buildings/veranda, models/buildingFile.js), a couch with a plaid (models/couch.js), a side
table with a book and a candle (models/sideTable.js); in the carrier scene it has a cold snap
of its own (the zone's weather).

### The night sky: eclipses, stars, planets, meteors, the aurora

(sim/sky.js, sim/eclipses.js, sim/nightSky.js, sim/starCatalogue.js, sim/aurora.js, render/sky.js,
render/nightSky.js; test/nightSky.test.js.) Everything by the scene's date, time and place.
Try it: `?scenario=skyValley&date=2026-08-12&time=20:29&lat=42.34&lon=-3.7&tz=2` (the total eclipse
over Burgos), `&date=2026-08-13&time=01:00` (a moonless night at the Perseids' peak, Saturn in the
east), `?scenario=winterPass&date=2026-01-15&time=23:00&lat=69.65&lon=18.96&tz=1&kp=6` (the aurora
over the snow at Tromsø).

- **Eclipses on their real dates**, from the sun's and the moon's own positions (no table):
  - **Solar** (sim/sky.js `solarEclipse`): the moon's disc over the sun's seen from the place (both
    topocentric; their real radii and separation): magnitude, obscuration, and the light still coming
    past the moon (`sunLightPast`, the sun's limb darkened). The sky darkens by the log of that light
    (`eclipseDark`): half the sun is hardly noticed, 99 % dims it, totality is a deep twilight
    (`skyEl` −10°: the sky's colours, the eye, the ground's and the clouds' light, `night` and the
    agents' sight all follow it). The dome draws the moon's disc over the sun's (both magnified alike),
    the corona with its streamers and pink prominences near and in totality, and a sunset glow all
    round the horizon; the bright stars and the planets come out (the limiting magnitude ~3.5).
    Partial or total by place: the 12 August 2026 eclipse is total in Burgos at 18:29 UT, partial
    (0.93) in Paris; its greatest off Iceland (65.1° N, 25.9° W, 17:46 UT) as published.
  - **Lunar** (`lunarEclipse`): the Earth's umbra and penumbra (Meeus 54, widened 2 % for the air)
    round the point opposite the sun; the moon's light left over its disc (the penumbra greys it, the
    umbra lets ~1/1000 through); the disc drawn greyed in the penumbra and a dull copper-red in the
    umbra, darker to its middle, a bluish rim at its edge; the moonlight on the ground and in
    `skyLightOf` falls with it. The total eclipses of 14 March and 7 September 2025 and 3 March 2026
    come out within 2 minutes and 0.01 of their published greatest times and umbral magnitudes.
  - **Jump to the next one** (Weather › Sky › Eclipses): the next solar eclipse seen here, the next
    lunar one seen here (the moon up), the next total lunar one (a blood moon), or the next total
    solar eclipse (the place moved to where it is greatest: `nextEclipse(W, { here: false })`). The
    date and the time are set to its greatest. Its read-out under Sky: the eclipse and the aurora now.
- **The moon by its height** (render/sky.js `moonTint`): its light through the air mass (extinction
  0.09, 0.15, 0.32 mag per air mass in red, green and blue, more in haze): white high up, yellow, then
  orange and red at the horizon; larger near the horizon (the moon illusion, ×1.3) and flattened a
  little by the refraction.
- **The stars wheel** round the celestial pole for the scene's latitude: the Yale Bright Star Catalogue
  (5th revised edition, Hoffleit & Warren 1991, NASA ADC / Harvard TDC: public domain; the 5080 stars to
  V 6.0, 6 bytes each, 42 KB embedded in sim/starCatalogue.js, made by `node scripts/buildStarCatalogue.mjs
  <bsc5.json>` from the catalogue's JSON form, github.com/brettonw/YaleBrightStarCatalog). One matrix a
  moment turns them from J2000 to the scene (`starMatrix`: the precession IAU 1976, the apparent
  sidereal time, the latitude): Polaris stands at the latitude, Sirius, Vega and Arcturus within 0.1°
  of an independent sum, so the constellations are the real ones. Their colour by the B−V index (the
  spectral type where the catalogue has none), their brightness by the magnitude against the limiting
  one (`limitingMag`: the twilight, the moon up, a town's glow, the haze and the weather's grey),
  dimmed by the air low down (0.22 mag per air mass) and twinkling the more air they are seen through.
- **The Milky Way**: a faint band in the dome along the galactic equator (`galacticMatrix`: its middle
  in Sagittarius, wider and brighter there and in Cygnus, mottled with star clouds, the Great Rift and
  the other dust lanes cut through it by noise; procedural). Seen only under a dark sky (the limiting
  magnitude over ~4.6: no moon, no town, no twilight).
- **The planets**: Venus, Mars, Jupiter and Saturn where they stand (Standish's Keplerian elements, JPL,
  1800–2050; Venus within 0.002° of Meeus' example 33.a, each opposition on its date within a degree),
  their magnitudes by distance and phase, their colours; the first four points of the stars' draw,
  steady (they hardly twinkle).
- **Falling stars** (sim/nightSky.js `meteorRates`, `pickMeteor`; render/nightSky.js): the sporadic
  meteors any clear night (a few an hour, more before dawn) and the showers on their solar longitudes
  with their radiants, rates and widths (IMO): the Quadrantids (3–4 Jan), Lyrids (22 Apr), Eta Aquariids
  (6 May), Perseids (12–13 Aug), Orionids (21 Oct), Leonids (17 Nov), Geminids (14 Dec); the rate by the
  radiant's height, the limiting magnitude and the cloud. Each flies away from its radiant, its speed
  on the sky by the shower's; about one in sixty is a fireball (green-white, seconds long, flaring).
  Their clock is the sky's (a running clock brings them faster). `fire.view.skyR.night.spawnMeteor({
  fireball: true })` throws one now.
- **Northern and southern lights** (sim/aurora.js `auroraAt`; Weather › Sky › Solar activity (Kp),
  `&kp=6`): the place's geomagnetic latitude (the dipole's pole, 80.8° N 72.7° W), the auroral oval's
  equatorward edge at magnetic midnight (66.5° at Kp 0 to 48° at Kp 9, as NOAA's charts), its width
  growing with the storm; overhead under the oval, low over the poleward horizon from nearer the equator
  (the arcs 105–320 km up over the Earth's curve, the tops' red seen farthest), toward the equator from
  the polar cap; strongest round magnetic midnight, dimmed by the air low down, only in the dark. Drawn
  as a few curtains (ribbon meshes, a noise shader: fine rays moving along, folds drifting, green below,
  red above, a pink lower fringe in a storm), behind the clouds; the lower edge fades out softly over a
  few percent of the curtain's height, wavering along it (it was a crisp cut line), the rays two scales
  of streak at less contrast (they read as hard straight bars). It lights a little: the hemisphere's
  light turns green and brighter on the snow, the water's sky colour with it, and `skyLightOf` gains
  up to `LIGHT.aurora` (0.03: a strong aurora about a quarter moon's).
- **By tier** (render/nightSky.js `SKY_TIERS`): the stars drawn (to V 6.0 on high and ultra, 5.5 on
  medium, 5.0 low, 4.5 lowest: the catalogue is brightest first, a draw range), the Milky Way's noise
  octaves, the meteors at once (4 on medium), the curtains and their segments (2 × 72 on medium). One
  points draw for the stars and planets, one for the meteors, a draw per curtain; the catalogue decoded
  once, the matrix and the planets per moment, the twinkle, meteors and the aurora's motion per frame.

### Clouds

(sim/clouds.js, render/clouds.js, render/lightningFlash.js; PLAN3 BW.) Try it: `?scenario=skyValley`
or the page `test/pages/clouds.html` (the sky alone, with a bench at each tier). The layer (cumulus,
stratus or storm; its cover and base: Weather › Cloud cover, Clouds, Cloud base) is one tiled field
drifting with the wind aloft and formed by the weather and the magicians' weather.

- **Medium and up**: the layer as a volume. Each pixel's ray is marched through it (`cloudSteps`): the
  density from the field (domed tops over flat bases, a storm's towers) worn by a small 3D noise, each
  step lit by the sun or the moon through the cloud toward it (`cloudLight`: self-shadowing),
  scattered forward (the silver lining), lit by the sky above and the ground below (dark undersides)
  and by lightning inside it. Marched at a share of the frame (`cloudRes`) and blended over frames;
  each ray's way in it takes short steps first (`CLOUD_MARCH`: a long jittered first step put one ray's
  look metres into a closed deck's base and its neighbour's hundreds, and the jitter's lattice showed as
  a honeycomb under the office film's storm), its light step jittered within ±30 %, and the noise that
  wears the edges is looked up twice, turned and scaled apart (`CLOUD_ERODE`: one tile, one scale
  printed its cells as they are); on
  high and ultra the sun's beams through the gaps (`cloudShafts`).
  The march's jitter is blue noise (`blueNoise`, 48² void and cluster, made once in ~40 ms), its tile
  shifted and its values turned by the golden ratio every frame; the frames before are held at low
  frame rates while the light on the clouds is steady (`cloudHold`: at least 0.75 kept; when the light
  changes it follows by the time alone, `cloudBlend`); where a direction was just outside the last
  frame (the picture's edge as the camera turns) the nearest of it is kept for a share
  (`uEdgeKeep`); and the dome reads the picture through a tent of four taps ¾ of a texel round. (The interleaved gradient
  noise before it showed as a fine stipple over the whole sky at low frame rates and a hexagonal dotted
  band at the right edge behind the helicopter in the office film.)
- **Low and lowest**, the environment map and the water's mirror: the flat layer shaded from the same
  field in the sky's shader (render/sky.js).
- **Shadows**: every material that wears `addCloudShadow` has the sun's light cut where the layer
  stands between it and the sun (the same field: two lookups).
- At night the stars are hidden by the cloud in front of each and by haze and fog; a lightning flash
  is capped by the exposure (the tone mapping's and the film camera's).

#### Clouds by the weather (PLAN3 DE)

The sky is not a fixed layer: it **grows and dies with the weather** (sim/clouds.js `cloudTarget`,
`stepCloudLife`, stepped by the simulation each step as `sim.cloudLife`, in the sky's time: × the
clock's speed when it runs). Three numbers follow what the weather makes of them, each at its own pace:

- **growth** 0 fair-weather cumulus .. ~0.35 congestus .. 1 cumulonimbus. Warm, moist air lifted by the
  sun grows the heaps (humidity × warmth × sun: up to congestus without rain), a shower grows them on,
  lightning, hail, a downpour or a storm called by its kind is a cumulonimbus. It comes in ~4 min (time
  constant `CLOUD_LIFE.grow`) and goes in ~8 (`decay`): a storm builds over ~10 minutes and rains
  itself out more slowly.
- **sheet** 0 heaps .. 1 a sheet: steady rain (nimbostratus) or fog's low deck, unless the air is warm
  and moist enough to heap it into showers.
- **cover**: cloudCover's (the sunshine, the rain, the fog, the cover set) and more as the air nears
  saturation (cloud forms in moist air); new heaps form where the field's tops break the rising level.

`cloudLayer(weather, t, life)` turns them into the layer: as the heaps grow they **merge** (the field
mixes in a second one of cells four times as big, `uCloudMerge`: neighbours run together into one mass;
its spread kept so the cover is still the share of the sky covered), **deepen** (520 m to 3.2 km),
their base sinks (1200 to 700 m), they **darken** (the light dies in their depth) and grow denser.
Without a life (a page, a test) the layer is the steady state.

**Rain shafts** (`rainShaftAt`, the shaders' `rainShaft`/`rainAlong` in render/clouds.js): under the
cores of the heaps (the field's tops: a share of the sky growing with the rain, 10–45 %, always inside
the cloud), from the base to the ground, leaning downwind (the drops falling at ~7 m/s); a thinner veil
under a sheet; **virga** when the rain is light and the air under the base dry (the shaft ends in the
air). Grey, lit by the sky's and the ground's light, by the sun a little, by lightning; fading into the
haze. Marched from the eye to the layer (`cloudRain` steps: 6 medium, 8 high, 12 ultra) in front of the
volume's clouds; three looks along the way on the flat layer (low, lowest, the mirror, the environment).
**Lightning** in a grown cumulonimbus (growth over 0.6) flashes in the sky at three for each ground
strike (the weather's `lightning`), in the deepest of a few places looked at round the eye
(`stormCoreNear`): the cloud's core lit from inside (render/view.js `lightning`).

## Hail (sim/hail.js; PLAN3 BQ)

The weather's **`hail`** (mm/h of water falling as ice, next to `rain`) and **`hailSize`** (the
stones' diameter in mm: 5 a pea, 25 a grape, 45–50 a golf ball, 65 a tennis ball, 100 a
grapefruit); a weather zone can have its own of both (models/weatherZone.js). Hail turns the
sky's clouds to a storm's (sim/clouds.js 'auto') and darkens the sun. Weather › Presets: *Hail
shower* (8 mm), *Hailstorm* (golf balls), *Stop the hail*; `&hail=20&hailsize=50` in the address.

- **The stones** (sim/ballistics.js `hailstone`): ice (900 kg/m³) falling at its terminal velocity
  v = √(4 g D ρ_ice / (3 C_d ρ_air)): 9 m/s for 5 mm (0.002 J), 20 m/s for 25 mm (1.5 J), 27–29
  m/s for a golf ball (16–24 J), 33 m/s for a tennis ball (69 J), 40 m/s for 10 cm (385 J).
- **What a stone does** (`hailStrike`, by the ballistic classes): a blunt projectile, so below a
  stuff's threshold it only bounces (its share of speed by the class's `keep`; turf and soil take
  it with a thud), above it: glass breaks (~5 J: a golf ball breaks a pane, a grape-sized stone
  does not), roof tiles and slates crack (~10 J), plaster and ceiling board, a car's skin dents
  (~8 J), thin wood splits by what is over ~12 J (its voxel's crack builds: ~600 J a plank),
  leaves, needles, twigs and the blades of grass and crops are shredded (from ~0.3 J); brick,
  concrete and stone are not hurt by any hail (it bursts into ice on them).
- **Statistical, not a body per stone**: every 0.25 s the stones falling on the place in that
  time are drawn (Poisson: rate / the stone's mass × the area); those that can hurt something
  (over 0.3 J) are thrown at random columns, at most 400 a tick (above that each stands for that
  many: its chance raised to the power, its crack multiplied). Each falls down its column to the
  first thing in its way: a crown (a leaf voxel stripped; half go on through), a pane, a tile, a
  plank, a car, the ground. Pellets too small to hurt are only counted for what lies.
- **It lies and melts**: its mass goes into the snow field (sim/snow.js) as a layer of ice pellets
  at 650 kg/m³, white on the ground and the roofs, and melts by the snow's own heat balance (the
  air, the sun on its greyer white, the ground under it): a few millimetres at 18 °C under a
  watery sun are gone within the hour; at 3 °C they stay.
- **Cars** (parked: their voxels; on the move: their footprint): dents (`c.hailDents`, `c.dents`
  in the car's frame), the windscreen crazed by a stone over ~20 J and shattered over ~120 J
  (sim/crashGlass.js `hailOnWindscreen`: the crash's own 'burst' and 'shattered' panes).
- **People** under the open sky (no solid roof within 12 m over their heads; a crown is no roof)
  are struck on the head and shoulders (~0.15 m²; a quarter of the stone's energy as harm, less
  with a helmet); with stones of 20 mm and over they run for the nearest place under a roof
  (well under it, not at the eaves: e.hailShelter, the AI's flee, ai/enemies.js) and stay there
  while it falls; you are struck too ('Hailstones – head!': WEAPONS.hail × the stone's energy).
- **Animals**: struck by their back's area (a crow ~0.03 m², a tiger ~0.7): a golf ball kills a
  crow or a rabbit in a few strikes (a bird in the air falls), a tiger hardly notices.
- **Drawn** (render/hail.js; PLAN3 DM): white ice balls round the eye (14 m), milky with a clear,
  darker rim and a little lumpy; their sizes spread under the storm's (D = hailSize × 0.25 … 1,
  most of them smaller: as many as keep the hail's mass, so a golf-ball storm is a few big stones
  among many small ones), each at its own terminal velocity (a 10 mm pellet 14 m/s, a 50 mm stone
  30 m/s), drawn out only a little by its speed (a ball, not a streak: the hail read as rain
  before). Off a hard face (concrete, paving, tiles, a car's steel and glass, planks) a stone
  bounces back up with half its speed and skitters on; off turf a little; in the leaves it stops.
  Then it lies (in a sward between the blades, low), gathering while it hails: white on the
  ground, the roofs and the cars, melting by the air's warmth (its radius down 0.01 mm a second
  per °C, more in the sun: a golf ball at 22 °C in about two minutes, a pellet in seconds), the
  oldest making way for the falling. At most the tier's `hail` (render/quality.js: 5,000 ultra,
  3,500 high, 2,200 medium, 1,200 low, 600 lowest), one draw call; ~0.7 ms a frame in node at
  2,500 stones. What a stone broke or burst: the impact effects (render/impactFx.js: ice shards,
  the tile's chips and dust, glass, splinters).
- **Its damage drawn** (PLAN3 DM): a car's dents (`c.dents`, each where it struck, in the car's
  frame) as a height map over its plan (render/hailDents.js: 256 × 128 texels, each dent a smooth
  bowl, a golf ball's ~7 mm deep and 14 cm across), the paint's normal and its clear coat's tilted
  by the map's slope on what faces up (the roof, the bonnet, the boot): too small for the body's
  vertices, plain in its reflections; laid on when a dent is added. A windscreen struck over ~20 J
  stars and crazes (sim/crashGlass.js), as in a crash. A tile cracked, a pane chipped and not
  broken: a starred crack drawn where it struck (a `crack` decal on the roof's slope: dark on the
  tiles, light in the glass; render/blood.js); a tile or a pane broken goes, its voxels falling
  (the boards under a tile show), the impact effects' fragments.
- **Heard** (audio/sound.js `updateHail`, audio/physics.js `hailKnock`): the stones within ~7 m,
  each a knock of what it strikes there: sheet metal pings and drums, tiles click, glass tinks,
  wood knocks, turf thuds, leaves rustle (louder and lower the bigger the stone); under a roof
  it is the roof drumming. A pane or a tile breaking is the strike's own sound.
- **Cost** (node, on a machine shared by a dozen agents): 2–6 ms a tick (0.25 s) on the hailstorm
  yard (most of it the people's search for a roof every 4 s), ~10–25 ms a simulated second;
  pellets (no stones thrown) ~0.1 ms a tick; ~1,000 stones drawn round the eye 0.3 ms a frame.
  The snow field it lies in is laid out again at most every 2 s while the hail strips the crowns.
- `?scenario=hailstorm` (cars, a greenhouse, a tiled shed, trees, three men, crows and rabbits,
  a concrete wall that does not care); test/hail.test.js.

## Trees, lightning, lava, breath and light

**Wet leaves and grass; rain on the glass** (PLAN3 DM): in the rain the leaves and the blades are
wet through, a quarter darker and glossy (the water a film; its drops knocked off by the next);
dew beads (a fixed pattern of cells on each leaf, glinting) sit only on still leaves in damp air
when it is not raining, and none of them glow (only hoar frost's crystals do): drawn in the rain,
white and glowing, they stood on the crowns as fixed specks, as if raindrops were stuck there
(rainyYard). The beads on the panes (render/glassRain.js, sim/glassDrops.js) are a 512-texel
texture over a 0.4 m tile, each bead's cap tilt smooth to its rim (0.8 there: a contact angle of
~70°), mipmapped so that at a distance they come to their mean, a faint wet sheen; clear water (a
touch lighter at its top): at 128 texels with a 45% grey wash each 1–2 mm bead was a texel or two
of clamped tilt, and the car windows read as milky, crazed, smashed panes (rainyYard, hailstorm).

**Trees and grass in the wind; detail by distance** (render/trees.js): the trees sway with
the wind (more towards the top, in its gusts), their branches swing, more towards their
tips, and the leaves flutter; the grass bends. Close up every leaf card and twig is drawn;
further off the crown is thinned evenly to fewer, bigger cards, the thin twigs are left out
and the leaves cast no shadows; the grass thins out to fewer, wider tufts and is gone past
~70 m (the turf shows). Their simulation is the scene's voxels (a crown is ~100 m³: finer
voxels for a tree close up would cost far more than a candle's patch).

**Trees and blasts** (sim/explosions.js, sim/trees.js): a blast shreds a tree's leaves and
blows them off (further out than it throws anything), snaps its branches (the thicker, the
nearer: right at it the wood is thrown, further off a branch breaks and drops), and splinters
its trunk close to it. The trunk's damage adds up blast after blast: a grenade at the bark
gouges it, a second one (or a rocket) cuts it through, and when half of its cross-section is
gone the rest snaps. A tree cut through comes down as one: it swings over about the cut, away
from the blast, slowly at first and faster, and lies along the ground (on top of what is
there), the stump left standing; its voxels lie where it came down (it burns there).

**Lightning** (sim/lightning.js; Weather: "Lightning (strikes a minute)", the Storm preset
sets 3, "Lightning strike now"; `&strike=x,z` in the link): in a thunderstorm a strike goes to
what stands highest round where it comes down (a tree, the church's tower and roof, a mast).
Where it hits the current heats what it passes in an instant: the wood under it for a few
metres is scorched and split along its length, a burst of steam at the top blows off leaves,
bark and loose parts (a roof's tiles crack), and what can burn there catches (a struck tree
burns, the grass round it catches). A tree is split by a strike and now and then breaks and
comes down (more likely struck a second time). Drawn as a jagged, forking channel that flickers
two or three times in a quarter of a second, the sky lighting up with it; thunder (the crack,
then the rumble). Not under cover: indoors, underground, in space.

**Lava in water** (sim/volcano.js): lava that runs into the sea is quenched (it sets in
seconds, the sea boils off it). Lava that runs into the canal or the pond boils them where
it touches: ~1 MW/m² of contact (three times that while it is molten and shatters), the
water heats to boiling and goes up as steam, a voxel of it boiled dry is gone, and the lava
sets with a dark crust against it. (A pond's bed holds its water: it seeps into the soil only
as far as the soil is not wet through.)

**Breath, dew and frost** (render/breath.js, render/trees.js; Weather: "Misty morning",
`&dew=1`): in cold air the guards' breath and your own show (what you breathe out is warm and
saturated: mixed into cold air it condenses, more the colder and damper; every few seconds,
faster when running). When the air is at its dew point the grass and the leaves of the trees
bead with dew (wet, glossy, the drops glinting); below freezing they are white with hoar frost. Dead fuels take up water
towards what the damp air holds (they are harder to light).

**The weather on people and animals** (sim/bodyWeather.js, render/bodyWeatherFx.js; described in
[People and AI: the weather on the body](people-and-ai.md#the-weather-on-his-body-hair-fur-and-clothes-simbodyweatherjs-renderbodyweatherfxjs)):
the rain wets each man region by region, from above and the wind's side, as open as the sky is over
him along the drops' slant (a roof keeps it off, a tree's leaves some, the wind drives it in under the
eaves); wading wets him to the water line and leaves its mark while it dries; puddles, passing cars
and breaking waves splash him; he dries by the air's temperature, humidity, wind and sun. The ground
under his feet cakes his boots, shins, knees, front or side with mud, sand, dust or blood in its colour,
washed off by water and rain, drying paler and flaking. Snow settles on his head and shoulders in the
cold and melts in warmth; a hard frost rimes his beard; his breath shows at his effort's rate; he
sweats with effort and heat. Hair, fur and live cloth move with the wind at him; he leans into a gale.
Dogs and animals the same, one value each, and they shake off when they leave the water. Stepped four
times a second per figure (staggered), drops near the camera only. The Rig's sculpt mode has a
🌧 Weather tab to set it all by hand on the agent.

**Light close up**: candles standing together (an altar's, a candelabra's) are one soft light
over them, each about a twentieth of a torch's (their heat release); the helmet lamp dims with
how near what it falls on is (the eye adapts): a white altar cloth a metre off is no longer
burnt white.

## The night's light

(render/nightLight.js, render/lightBeams.js, sim/lights.js; PLAN3 CI.) Try it:
`?scenario=windowEntryNight`, `?scenario=surveilPost`.

- **The night as the agents see it**: the same light model as the AI's (ai/perception.js
  `skyLightOf`: the moon by its phase and height and its eclipse, the stars, the aurora, a solar
  eclipse's darkness, the cloud cover) lights the scene, and the
  eye is adapted to it (the exposure 1.9–2.8 by how dark it is). A town's glow on the horizon and on the
  clouds' undersides where the world says it is a town (`world.city`, `world.cityGlow`); the night's
  tone in the grade (render/post.js `uNight`: the dim parts grey-blue, the contrast eased).
- **Beams**: torches, weapon lights, flood lights and cars' headlights drawn as light scattered in the
  air (render/lightBeams.js): seen in fog, mist on a damp night, rain, falling snow and the smoke each
  runs through; thin in clear air, gone by day; soft to the rim and along their length. Each throws a
  spot: the pools of real spot lights, and a soft disc on the face its beam meets for the rest. By the
  tier (`beam`: 0 smooth; 1 smoke sampled along it and drifting motes; 2 more sides and a hot core).
- **Lightning**: the bolts' strokes on a capped frame clock (render/view.js `BOLT_STEP`), so a slow
  frame does not skip a stroke or its flash; the fog lit with the sky for the flash.
- The frigates' stern lanterns are lit by night (render/frigate.js `setLanterns`).

## The waterfall, the river, the mill and the volcano

A **waterfall** (models/islandFall.js, sim/river.js, render/waterworks.js) is on the other side
of the island from the volcano, in the west: a stream on a rocky height pours over a 4.4 m cliff
into a plunge pool. The sheet of water leaves the brink at the speed of critical flow there
(depth ≈ 0.715·(q²/g)^⅓) and falls free in a parabola, white with air lower down, with spray and
mist rising off its foot (it keeps the rocks and the ledge wet). Behind it a **walkway** is cut into
the cliff: from the level rock beside the pool you step up onto a ledge in an alcove under the brink
and walk behind the falling water (it passes ~0.8 m in front of you at head height) and out the
other side. From the pool a **river** runs down through the land to the sea, in level reaches held
by sills of rock it pours over (small cascades), and out over the beach into the sea. Its water is
voxels (it soaks, boils off, freezes); the source gives a steady 1 m³/s, and through every
cross-section of the river v = Q / A (A the open water there, less any ice): slow in the deep
pool, faster in the narrow race at the mill. What floats (a crate, a swimmer) is carried down to
the sea. A dam (anything solid filling a section) stops the river below it; frozen to the bottom
it is shut too; dried out (lava, a crater in the bank) the source fills it again. Running water
freezes more slowly than still water.

A **water mill** (models/mill.js) stands on the river: a rubble-stone mill house with a timbered
gable, millstones, a hopper and sacks inside, and an undershot water wheel on its river side, its
outer bearing on a race wall that narrows the river at the wheel. The wheel turns with the water:
the drag of the current on its immersed paddles, ½ρ·Cd·A·(v−u)|v−u| (u its rim speed), against
the friction of its gearing and grinding stones, with the inertia of the wheel and the runner
stone: it spins up over seconds, runs a little slower than the water (~4 rpm), and runs down and
stops when the river is dammed or dry, the ice grips it, or it is out of the water. The mill is an
object of its own: put it on any river bank, or in a whirlpool's current.

A **volcano** (models/volcano.js, sim/volcano.js) stands on the island's main hill. It sleeps
until a dragon moves within 6 m of its crater; then it erupts: a blast in the crater (heard
far off), lava welling up in the vent at 1.5 m³/s (molten basalt at 1200 °C, which fills the
crater, runs over the rim and down the flanks as a liquid, sets grass, trees and houses alight
and sets into dark rock as it cools), glowing lava bombs thrown out of the crater, and a hot
ash column over it. After three minutes it calms down.

Its voxels are hidden and the cone is drawn as a mountain over them (render/volcano.js):
dark basalt with rough clinker on the old flows, grey ash streaks, red-brown oxidised scoria
and sulphur crusts round the crater, scrub on the lower flanks; while it erupts the crater
and the vent glow. Fresh lava open to the air crusts over: dark rock glowing dull red, with
bright cracks that shift as the flow moves under it. Lava that reaches the sea is quenched:
it sets within seconds and the sea boils off it in clouds of steam.

## Water on the land: run-off, mudflows, evaporation and floods

(sim/runoff.js, sim/rainPuddles.js, sim/openWater.js, render/rainPuddles.js; PLAN3 CX.) Try it:
`?scenario=terrainWater&rain=80` (a valley down to a sandy shore; Weather › Rain).

- **What soaks in and what runs off.** The rain on the open ground is the rain water's field
  (sim/rainPuddles.js: a depth of water per voxel column). Each ground takes it in by what it is:
  rock and paving next to nothing (0.1–0.5 mm/h), sand much (25–30 mm/h after a first 30–40 mm),
  soil and turf some (4–5 mm/h after a first 8–10 mm), mud and saturated soil hardly. What it
  cannot take runs off: in ten minutes of 30 mm/h on a 1:4 slope, rock sheds ~95 %, soil ~60 %,
  sand nothing.
- **Downhill** (sim/runoff.js): a shallow-water flow on the column grid, the local inertial form
  of the shallow-water equations (Bates, Horritt and Fewtrell 2010): a discharge per metre on every
  face between two columns, driven by the slope of the water's surface, slowed by Manning's
  roughness (paving 0.015, bare ground 0.03, grass 0.045), no more than critical flow over a
  voxel's step (a weir), no column giving more than it holds: the volume is conserved exactly.
  Sub-stepped by its stability limit (Δt ≤ 0.7·Δx/√(g·d)), four times a second at most, and only
  over the box of columns with water in it. The voxel ground's terraces (steps a voxel high) are laid
  as a ramp under the water (`rampTerraces`), so it runs down a slope instead of standing on each
  step; a wall, a kerb two voxels high stays a step. A sheet a millimetre deep creeps at a few
  cm/s; in the V of a valley it gathers into a stream (on a 1:4 grassy valley in 80 mm/h: ~1.2 l/s
  at its foot against 0.05 l/s across as wide a strip of its side), running at tens of cm/s.
- **Into the ponds, the rivers and the sea.** A column whose top is water takes what runs in and
  gives nothing back: a pond's or a river's water is voxels, so the run-off becomes its run-off
  (sim/water.js: a voxel's worth over its surface is a new layer of water voxels); the sea (a
  column under the sea's level, the tide's: sim/seaState.js) takes it. An open field (the world's
  ground goes on past its edge) lets it run out over the edge at its normal depth (Manning).
- **Mudflows.** The flow's shear on the ground, τ = ρ·g·d·S (S the slope of its surface), over the
  ground's own threshold (loose soil ~2 Pa, mud 1.2, ash 0.6, sand 0.3–0.6, turf held by its roots
  ~15, gravel ~8; rock and paving never) picks up earth at k·(τ − τc) (Partheniades; k = 5·10⁻⁵
  m/(s·Pa) for loose soil), up to a share C = min(0.55, 0.06·(τ − τc)) of the flow; the earth goes
  with the water and settles (~1 cm/s) where the flow carries more than it can: the slope eases,
  the stream spreads, the water stands. More than a fifth of earth is a mudflow: drawn brown and
  opaque, and the ground under it muddy (sim/mud.js). Earth taken from a column a voxel's worth at a
  time lowers it a voxel; earth laid down is a voxel of mud on top (at most 120 voxels a step). A
  cloudburst (100 mm/h) on a bare 1:2 soil slope: ~2 m³ of earth moved in twenty minutes, the
  flow up to half earth, a fan of mud at the foot.
- **Drawn** (render/rainPuddles.js): the sheet as before (the sky and the scene mirrored, the
  ground seen through it, the rain's rings; near the eye the rings are waves, PLAN3 DL,
  render/puddleWaves.js: a wave field of 2.5 cm cells over a window round the eye (12, 8, 4.8 m by the tier:
  `puddleWaves`, none on low and lowest), the wave equation at the ripples' speed (0.23 m/s, slower
  under 6 mm), the dry edge a wall they reflect off, damped by γ = 2 + 2.5·10⁻⁵ / d² so they die out
  in the last millimetres; further off the rings fade out as the water thins; not over a pond, a river
  or the sea, nor on its bank within 3 columns and 15 cm over its level (`pondMargin`): the rain there is
  theirs, and it was drawn there in the columns' squares over the pond's edge, the pond switching
  between that and its own smooth sheet; the depth drawn eases down over 4 s, `SHOWN_FALL`), and where it runs, ripples carried along at its speed
  (two layers half a period apart, so the pattern never stretches), rougher and streaked with foam
  the faster; brown with the earth it carries. One continuous sheet (`puddleSheet`): a vertex at
  each corner of the wet columns, shared by the columns round it, its height their water's mean over
  the ground's ramp and its depth their mean (a dry column counting none, so it thins out at its
  edges); it was a flat square a column at the voxel's top, so run-off drew as a ladder of strips, one
  a terrace, and a flooded plain as a checkerboard. Round the wet columns a rim of the dry ones next to
  them is drawn too (PLAN3 FO), its outer corners on the ground with no water (`cover` 0, the share of
  the four columns round a corner that are wet): the sheet fades out across it, so a plain whose columns
  are wet and dry by turns as it fills or drains is one sheet with soft edges, not squares. Its light is
  the shared water look (render/waterOptics.js): where the scene is copied behind the water
  (`wRefrOn`) the ground under it bent by Snell's law and dimmed and tinted over the light's path by its
  depth, its own scattered colour where it is deep, the sky and the scene in it by Fresnel; drawn straight
  to the screen the same as one blend, its body by its depth. The earth it carries is its turbidity
  (`wAbsorb`/`wScatter` of its concentration over `RUNOFF.mudConc`): muddy water, brown, its surface
  still water's; only near the most a flow carries (`RUNOFF.maxConc`) is it drawn as wet earth, matt
  (the water works' surge had been drawn as earth: it read as mud or gravel). Its foam in streaks along
  the flow, a metre long, not flecks.
- **Evaporation** (sim/openWater.js `evaporationRate`, Penman 1948 for open water): E = (Δ·Rn/λ +
  γ·Ea)/(Δ + γ), Rn the sun the water takes in less what it radiates to the sky, Ea Penman's wind
  function 0.26·(1 + 0.54·u) mm/day/hPa times how dry the air is; water warmer than the air at
  least as Dalton gives from its own temperature. A summer noon (28 °C, 35 %, 4 m/s, sun): ~0.9
  mm/h; a grey autumn day: ~0.03; none while it rains. The puddles dry by it; the ponds and rivers
  (each column's top water voxel, every 2 s) lose it from their surfaces (a hot spring's water, 50 °C
  and more, is sim/geothermal.js's).
- **Rain and floods.** The rain on a pond or a river is its own (sim/water.js); the run-off of
  everything round it runs in. A river or a pond risen over its banks spills: the water left on the
  land beside it (a voxel deep, or a film) is a sheet of the rain water's field again
  (`strandedToSheet`), which runs back down into the river as it falls, soaks in and dries. A river
  that runs out of the world runs on past the edge at the level it had at the start (a weir there:
  what rises over it runs out). A flash flood of 6 l/s into a channel 0.6 m wide: it rises, spreads
  over the flood plain, and when it has passed the plain drains and the river falls back.
- **The ledger** (w.waterLedger): kg of rain, evaporated, soaked in, run out over the edge, into
  the sea, into the ponds, earth eroded and laid: the water is conserved apart from the rain and
  evaporation (test/openWater.test.js).
- Costs: on a 72 × 72 m terrain at 0.25 m (82 944 columns; node): dry, nothing (0.01 ms a step: the field is not even made until it rains); in 60 mm/h ~35–39 ms a step of 0.25 s (2 sub-steps; the earth once a second), ~140–160 ms a simulated second, ~27 ms a step while it drains after; the open water's look every 2 s ~0.6 ms. Against the voxel world of that size (~2 s a simulated second on the CPU) a few per cent.

## The sea, storms and the island group

The **sea** (render/ocean.js) is a sum of Gerstner waves travelling with the wind: the
wind speed sets their height (a fully developed sea, significant wave height ≈ 0.025·U²,
capped at 2.2 m) and length (longer waves run faster, ω = √(g·k)); a low swell remains
in a calm, and whitecaps break on the steepest crests above ~6 m/s. Rain roughens it with
rings. Its colour comes from the depth down to the real bottom under it (the voxels, kept
up to date): clear turquoise over sand where it is shallow (you see the bottom), dark blue
where it is deep, grey-green under a grey sky; the sky and the scene are mirrored in it by the
Fresnel law (*Reflection and refraction*, below).
On the shore the waves shoal, turn to face it and break, spilling or plunging (*The sea by its
floor, the wind and the moon*, below), with foam along the waterline; against a hull they are damped in its lee and slap against it in foam.

**Storms** (Weather › Storm, or `&storm=1`): a gale (the wind goes up to 35 m/s) with
driving rain under a low dark sky and lightning flashing over the sea. The sea builds with
the wind: above ~10 m/s the waves keep growing (up to 4.5 m here) and lengthen, whitecaps
break on most crests and the wind tears the foam off them into streaks (spindrift). The same
wind drives any fire, and bends the grass flat.

**The island group** (models/archipelago.js, render/archipelago.js): the ship and the island
lie in a group of islands, drawn round whichever zone you are in: a large high island, a
long one, volcanic cones, islets, a sand cay and a sunken reef ring, each with its fringing
reef and lagoon, on a deep ocean floor with ridges and troughs. The sea floor runs on from
the island's own voxels (a shelf sloping away from it), and the sea takes its depth from it:
light and clear over the reefs and lagoons, deep blue beyond, surf on the other shores.

**Photographed surfaces**: grass, beach sand, the hilltops' rock, basalt and burnt ground are
photographs (CC0 scans from [Poly Haven](https://polyhaven.com): `aerial_grass_rock`,
`coast_sand_01`, `aerial_rocks_02` and `burned_ground_01` by Rob Tuytel, `dark_rock` by
Amal Kumar; src/render/photo/), colour and normal map, laid on all three axes in world
space over the voxels' own colours (so charring, wetting and glow still show), and on the
volcano and the other islands. **Grass** is real blades, a tuft on every grass voxel, bending
in the wind (its strength and direction, gusts running across). A lighter sets it alight.

**Swimming**: the open sea is water to the walk-through too. In deep water you float with
your head out, riding the waves; hold C / Ctrl to dive and Space to come up; under water
you swim where you look (W and the mouse) and breathe from your mask.

### The sea by its floor, the wind and the moon

(sim/seaState.js, render/oceanShore.js; PLAN3 CX.) Try it: `?scenario=terrainWater` (Weather › time
12:15 and 18:30: high and low water, a 3.2 m spring range), `?scenario=dunes`.

- **The wind's fetch.** Over a fetch F (weather.fetch, km; a terrain's sea: its `fetch`) the sea
  grows only so far (JONSWAP): g·Hs/U² = 0.0016·(g·F/U²)^½, g·Tp/U = 0.286·(g·F/U²)^⅓, at most the
  fully developed sea. 10 m/s over 10 km: Hs ≈ 0.5 m, Tp ≈ 2.9 s (the open ocean: 2.2 m, 7 s). No
  fetch given: the open sea, as before.
- **Shoaling.** A wave keeps its energy flux as the water shallows: its height goes as
  Ks = √(c_g0/c_g) (ω² = g·k·tanh(k·h)): a little lower at middle depths (~0.91), then higher,
  shorter, slower and steeper towards the shore. It breaks at H ≈ γ·h: 0.78 for the drawn sea and the
  boats (`shoalFactor`: one rule for both, at least 12 %), the beach's own index for the surf
  (Weggel: higher on a steeper beach and for a longer swell); in the surf zone it stays at γ·h.
  The spray's impacts on what stands in the sea take the same rule (sim/waveSpray.js `shoal`).
- **Breaking: spilling or plunging** by the Iribarren number ξ = tan β / √(H0/L0) of the beach
  (Battjes): under 0.5 spilling (white water tumbling down the front of a long crest; the surf zone
  white behind it), up to 3.3 plunging (the crest sharper, leaning forward, a line of white where it
  lands), surging past that (it runs up a steep face unbroken).
- **Refraction.** The part of a crest in shallower water goes slower, so the crests turn to lie
  along the depth contours (Snell: sin θ / c the same along a ray; the rays spreading Kr =
  √(cos θ0/cos θ)). The sea's floor field (`seaFloor`: per column the depth under the level now, its
  slope, and the time a wave of the sea's period takes from there to the shore: the eikonal over the
  depths, each crossed at its own speed) gives, in water shallower than ~0.4 of the waves' deep-water
  length, the shore's own wave: its crests the lines of equal travel time, running in along its
  slope, higher by shoaling and Kr, steeper as they go, broken at the beach's index. It takes over
  from the open sea's waves there (`shoreWave`; the shader's `oShore`, a half-float texture of the
  field). Again when the tide has moved half a voxel or the ground changed (at most every 4 s).
- **The tide** (`tideAt`, `stepSeaState`): the equilibrium tide of the moon and the sun where
  sim/sky.js has them: the semi-diurnal part of the tide-generating potential, (3/4)·K·cos²φ·cos²δ·
  cos 2H (K = (M/M_E)·(R_E/d)³·R_E: 0.36 m for the moon at its mean distance, 0.16 m for the sun),
  with a tenth of the diurnal part (sin 2φ·sin 2δ·cos H), scaled to the scene's spring range
  (`tideRange`, m; a coast's lag `tideLag`, h). Two highs and two lows a lunar day, each day's ~50
  minutes later; springs at new and full moon (the scene's range: 3–4.5 m for 4), neaps at the
  quarters (~a third of it); a near moon (perigee) more. It needs the sky's clock to move: with
  `clock: 'running'` the sea rises and falls over the hours; set the time and it is that hour's tide.
  The sea's level moves (sea.level0 the mean), and with it the drawn ocean, the shoreline, the
  swash and the wet sand (the depth map, every 3 s), what floats on the sea (the boats' water level,
  the frigates'), the waterline the spray breaks on, the rain water's sea columns.
- **In the simulation and the view alike**: the boats feel the shoaling and breaking (their waves
  by the depth under them) and, in the shallows, the shore's turned wave as a plane wave over the
  hull (sim/buoyancy.js stepFloats); with a view the very waves drawn (render/ocean.js heightAt).
- Costs: the sea floor field ~60 ms on that grid, again only when the tide has moved half a voxel (every ~10–20 minutes of a 3 m tide) or the ground changed (at most every 4 s); the tide ~3 ms once a second while the clock moves (the sun and the moon by Meeus), nothing without a range; the shader: three more texture reads a vertex near the shore, the shore's wave a sine.

## Sea life

The sea is full (models/seaLife.js, sim/seaLife.js, render/seaLife.js). A **sea life** object
marks an area (its kind: a *reef*, the most and coral; a *coast*; a *harbour*, sparse; a *river*
mouth); when the world is built its creatures and plants are **laid out on the real bed**: the
water column at every metre (the surface, the sea's or the water voxels', the bed under it, rock
or sand), each only where the water is deep enough for it and the bed is its own. Dolphins in pods
and humpback whales are part of it too: [Dolphins and whales](walk-through-and-creatures.md#dolphins-and-whales).

- **Plants**: kelp forests (≥ 1.6 m of water, 0.75–0.95 of the depth tall), wrack on the rocks in
  the shallows, seagrass meadows on sand, coral heads (branching, brain, fan) on a reef. Drawn
  instanced in chunks of 16 m (culled out of view, faded out far off), **swaying in the vertex
  shader** in the world's frame: the waves' to-and-fro (stronger the higher the sea), more up the
  plant, leant over by the current (w.sea.current).
- **Fish schools**: one record per school (its centre wandering its home water, at its depth),
  each fish an offset from it pulled back to its slot by a spring, so the school holds its shape
  and moves as one. A swimmer close, a shark, a splash, a round into the water: each fish darts
  off from it, the school bolts; then they come together again. Drawn instanced, one mesh per kind
  (sardines, yellowtail snappers, damselfish), only within 55 m of the camera, the tails wagging
  in the vertex shader. **Bigger fish** (a grouper, a wrasse) keep to their rocks and dart off.
- **An octopus** sits on the rocks, its colour going to the bed's as it sits; disturbed, it
  flushes dark red, **jets off** mantle first, arms trailing, in a **cloud of ink**, settles 5–8 m
  off and goes pale to the bed again.
- **Jellyfish** drift with the current, pulsing; **crabs** scuttle sideways about the bottom and the
  strand and run off from a man; **rays** glide low over the sand and burst away.
- **Sharks** (a blacktip reef shark) cruise the deepest water there is, never into water too
  shallow (they feel ahead and turn). A man in the water within 45 m is **circled**, the fin up
  through the surface, the circle closing from ~10 m to 3 m, then the rush and the **bite** (you hit
  and held a moment; an agent hurt), past and round again. Like the big cats it has a courage: a
  **hard splash** or a **round into the water** (sim/wounds.js: a shot that meets the sea makes a
  spout and a crack, 'shotWater'), a blast, fire held over it or a wound **turn it away**; under
  water what comes from the air is ~30 dB weaker. It keeps off round you and comes back from
  another side when it is quiet.
- **Seen from above and below**: everything is under the water's look (addUnderwater: red going
  first, bluer and darker deeper, the caustics), so it shows through the sea's refraction from
  above in the shallows, and under water when you dive.
- **Cost**: far from the eye they think less often (the animals' LOD), the schools are one record
  each, the fish are drawn only near the camera, the plants are instanced and culled by chunk.

| scene | what | sea life a step (sim) | whole step, none → with it | the draw's CPU a frame | drawn |
|---|---|---|---|---|---|
| Reef | 282 fish in 8 schools, 1 shark, 4 octopuses, 2525 plants | 0.13 ms (eye mid-scene); 3.2 ms with you among them on a loaded machine | 26.7 → 23.6 ms (noise) | 0.7–3.0 ms | 320 meshes, ~223 k triangles |
| Camp island | 204 fish in 6 schools, 1 shark, 3229 plants | 0.11–0.8 ms | 99.6 → 129.7 ms (noise: the machine shared) | 0.66 ms | 209 meshes, ~198 k triangles |

(Measured in node on a shared, loaded machine: the whole step varies more from run to run than the sea life costs. The GPU frame time was not measured: the browser was not available.)

Where it lives: round the **camp island** (a coast: schools, crabs, rays, seagrass, a blacktip in
the deepest of its shallows), the **Fantasy world** (round the dragon island, in the village's bay,
in the great forest's river and its mouth with a shark come up into it), the **harbour** (sparse:
sardines, jellyfish), the **lake island** and the **islet**. The **Reef** scene
(`?scenario=reef&walk=1`): a warm coast to swim along, palms on the land, the shallows with rocks,
coral and seagrass, a kelp forest on the drop-off, schools, an octopus, rays, and a shark further
out.

Tests: test/seaLife.test.js (plants only under water on their own bed; a shark circles and bites a
swimmer; a splash and a shot drive it off; a school scatters from a swimmer and regroups; an
octopus jets off in ink; the cost bound).

### Schools of fish

(sim/fishSchool.js, render/fishLook.js; PLAN3 BY.) A school is boids under sim/seaLife.js: the fish
keep together, turn as one, split and close round a diver, a boat or a torpedo (an obstacle is a
capsule), and scatter from a splash or a shot; a dolphin's or the whale's own splash frightens a school
only right over it. A shark attacking near, or dolphins swimming round a sardine or snapper school,
pack it into a **bait ball** (sim/fishSchool.js BALLS): tight, milling, edging off; a strike bursts it.
Schools live in the reef and under the submarine (seaLife kind `open`).

Drawn instanced (render/seaLife.js, `FISH_TIERS`: ~590 triangles a fish on high, ~260 on lowest), each
species its own lofted shape and skin (render/fishLook.js: a slim sardine, a deep, barred sergeant
major, a heavy grouper; forked, square or rounded tails; fins; eyes with an iris), counter-shaded, a
silver flank that mirrors the water's light and flashes as the fish rolls into its turn, the sea's
light by depth (red goes first).

- **Their shapes are a file** (FEAT-200, PLAN3 GY part 5): `public/library/objects/creatures/sea/fish/figure.glb`
  (320 KB), a variant a species at a quality tier's detail (`sardine@1.25` … `wrasse@0.5`: 25), each its mesh as drawn
  (position, normal, aFish, triangles), the numbers the shapes were lofted from in its data; render/fishLook.js
  `fishGeometry(kind, detail)` reads it (its arrays shared by every mesh of it), the scene waits for it
  (SeaLifeRenderer `filesReady`). Its library object (object.glb, lod1, lod2) the five species side by side.
- **How they swim is their rig file's tuning** (`public/examples/rigs/fish.rig.json`, the Rig workbench's Tuning
  table, live): the beat (beatBase + beatPerLength × body lengths a second, at most beatMax), how hard (swing…), the
  bend, roll and pitch into a turn, a lone fish's beat, and the body's wave in the vertex shader (wave, sway…, bendSway:
  uniforms). test/seaPoses.test.js: the poses the same as the code with its numbers inline.
- **The octopus, shark, jellyfish, crab and ray are a file too** (FEAT-200, PLAN3 GY part 5):
  `public/library/objects/creatures/sea/sea-creatures/figure.glb` (98 KB), a variant a creature: the octopus's mantle,
  head, eye and its arms' six tapering segments, the shark (grey over white by vertex), the jellyfish's bell and
  tentacles, the crab and the ray, as drawn. The renderer builds its creatures once the figure is read (the scene waits:
  `filesReady`). Their motion is `public/examples/rigs/sea-creatures.rig.json`'s tuning: the octopus's arm rates, phase,
  curl, sway and jet, its mantle's nod and breath; the shark's wag and its body wave (uniforms); the jellyfish's pulse,
  the crab's scuttle, the ray's ripple and flap.

## The beach and wind-blown sand

**The beach** (models/beach.js): from the sea up, a wet strand at the waterline (dark, washed
by the sea), the dry sand above it rising gently to a berm, a line of driftwood where the high
tides left it, and behind it low dunes (their crest wandering along the shore) tufted with
marram grass, easing into the land. The camp island's south shore, outside the base's south
wall, is one (models/campIsland.js `beach`, `beachFrom`/`beachTo`: the sector of the shore); the
Beach object (Edit world › Nature) puts one anywhere, the sea along its +Z edge.

**Wind-blown sand** (sim/sand.js, once a second, on every column whose top is sand: a beach, an
island's shore, a terrain's sandy area):

- *Wet or dry.* The strand (its top within 0.3 m of the sea, or beside standing water) is
  always wet; rain soaks the rest where it reaches (sim/rainPuddles.js) and it dries again over
  half an hour to an hour, faster in sun and wind. Wet sand does not move.
- *The wind at the surface.* The weather's (2 m) or, where the air is stirred (a helicopter's
  downwash), the air's (sim/airAt.js); in the lee of what stands upwind (a wall, a crate, a log,
  a dune's crest, marram) slowed over a wake ~10 heights long. Its friction speed by the log
  profile, u* = κ u / ln(z / z0), z0 ≈ 0.1 mm.
- *The threshold* (Bagnold): u*t = A √((ρs − ρ) g d / ρ) ≈ 0.23 m/s for dry sand of 0.25 mm,
  ≈ 5.7 m/s at 2 m. Under it nothing moves; damp sand needs more.
- *The flux* (Lettau and Lettau): q = C (ρ / g) u*² (u* − u*t), C = 6.7: ~0.015 kg/m/s at
  9 m/s, ~0.05 at 12, rising faster than the cube of the wind. It is carried downwind column
  to column, a share fanning out to the sides; it piles up against what stands higher than a
  dune's step, and behind a thing the flanking streams curl into its wake and drop there (a
  shadow dune). Drifts steeper than the angle of repose slide; a drift a voxel deep becomes a
  voxel of sand, a column scoured a voxel down loses its top (hours of a gale).

Drawn (render/sand.js) only near the camera: low streamers of grains skimming and hopping
downwind a hand's breadth over the dry sand, as many as the flux (none where it does not
move); in a strong wind (PLAN3 DL, `SandHaze`) a haze of blowing sand instead: its density by the
flux (`sandHazeOf`) carried on downwind over the columns in the wind's order, thinning over a few
metres (further in a storm), going on at its height off a crest (streamers over the slip face,
coming down further on: `hazeField`, 5 times a second), drawn as layers over the ground
(render/quality.js `sandHaze`: 10/8/5/3/0) up to a hand high in a fresh wind and ~1.8 m in a storm
(22 m/s), its density falling off with the height, streaked along the wind and running with it; the
wisps fade into it. 0-3 ms a frame in a gale on the laptop (medium); ripples on the dry sand, ~10 cm apart, their crests across the wind that made them
(the rain smooths them); fresh drifts paler, rain-soaked sand darker.

Sand blown onto what is not sand (a road, a path, a pad beside the beach) lies there as a skin
(`F.skin`) and is carried on from there, so it crosses a road rather than stopping at the sand's
last column; drawn there too.

**Leaves** (sim/foliage.js): the dry litter lying is whirled up by the wind a foot over the ground
(~0.75 of the 2 m wind, in the lee of what stands: sim/windShelter.js; stalled right in front of a
wall, the eddy at its foot) and blown on in hops; a leaf blown at a wall, a kerb, a car stops there
and drops at its foot (its way checked in steps under half a voxel: a gust's step jumped a thin
wall). So they travel across the place and pile up in corners, against walls and kerbs, in hollows
and in the lee; where they come to rest on others they lie higher (`L.pile`, per column). The
counts stay bounded (`MAX_FLYING`, `MAX_GROUND`).

Cost: the camp island (~4 000 sand columns, all its shores) adds ~2 ms once a second of
simulated time (the lee is worked out again only when the wind turns or the ground changes;
the columns looked at again at most every 10 s, and only those that changed): ~0.1 ms a step
on average against the scene's ~100 ms (node, 0.05 s steps, a 12 m/s gale).

Try it: `?scenario=campIsland&walk=1&dryGale=1&at=52,4.1,79.5,180` (Weather › Presets › Dry gale).

### Sand banks, the swash and dunes

(models/beach.js, models/dunes.js, render/shore.js, render/waterSurface.js, render/waterOptics.js;
PLAN3 BX.) Try it: `?scenario=dunes`.

- **Under the water**: a sand bank some metres out with a channel through it, a low ridge and its
  runnel close in (models/beach.js `seaFloor`, the beach's `bars`); the swell shoals and breaks over
  them. Ripple marks on the sand under the shallows and on the wet strand, their crests along the
  waves.
- **The swash** (PLAN3 DL; render/oceanShore.js `SWASH_GLSL`, sim/seaState.js `swashAt` and the rest:
  the same rules): the breaking wave, its run-up and its backwash are one water surface. One swash a
  wave: the wave count u = (time to the shore + t) / Tp + a wander along the shore (`swashJit`); the
  crest that reaches the waterline at u = n + 0.75 starts swash n. Its front (a ballistic swash slowed
  by friction and the water soaking in): up fast to its reach in 0.35 of the period, back slower and a
  quarter of its reach under the still level (the run-down) as the next arrives. Its reach by the waves
  (`swashReach`), by the wave (the groups, 0.7..1.3, the sea's own wave as high: `swashGroupAt`) and in
  lobes along the shore that change from wave to wave, its edge ragged. The sea's surface itself runs
  up the sand (render/ocean.js: the ground's height over the still sea in the depth map's fourth
  channel, the terraces smoothed as the mesh ramps them: `groundElevation`): a sheet thin at its front
  and deeper behind (at most 3-14 cm by the waves), lying as the sand does, nothing past its front; the
  bore's foam carried up and back on it, a lacy band at its front, thick going up and thinning as it
  drains. The sand it leaves glossy and darker with the film soaking in, matt again in ~2.5 s
  (`swLeft`: the time since its front went back down past it); dark to a ragged line about its highest
  reach (1.3 × the mean), dry and pale above (`addUnderwater` `wet`); the sand the backwash draws the
  water off is not tinted as under water. The open sea's waves have no floor on the sand at the
  waterline any more (sim/seaState.js `shoalFactor`: a 12 % floor lifted them a fifth of a metre over
  the beach and dropped them under it: the water vanished instead of drawing back). Past the sides the
  beach is carried on past (render/edgeGround.js `shoreSkirt` `sides`, render/ocean.js `uSkirt`) the
  sea's floor, the shore's wave and the swash go on as at the edge. The strand's one-voxel terraces are laid onto one ramp (mesher.js
  `GROUND_RAMP`, its reach by the tier: `groundRamp`); the beach's colours fade over a few metres.
- **The tide line**: shells, clumps of wrack and weathered driftwood logs (models/beach.js
  `beachShore`, render/shore.js, by the quality's `shore`; drawn only: they do not burn).
- **Dunes** (models/dunes.js; the beach's `rows`, `blowout`, `paths`): rows shaped by the wind, a long
  slope to the sea, a crest, a steep slip face to the land; marram in tufts on the crests and sides
  bending in the gusts; a blow-out scoured through the first dune with its lobe of sand behind; a path
  winding through. The dry sand blows as above (sim/sand.js). The sand is hex-tiled on every tier but
  the lowest (quality.js `hexGround`); past the world's edge the beach's cross-section carries on
  (render/edgeGround.js `shoreSkirt`). The skirt's sea floor stays under the sea (no roll lifts it
  out) and falls away past the corner on the sea's end, as the ocean's floor does; the strand within
  the tide's reach is drawn as sand, the land inland as its own ground (at low tide the sea was a
  canal between meadows running to the horizon).

## Waves breaking on what stands in the sea, and their spray

Whatever stands in the sea (a sea stack, a statue's plinth, a breakwater, a quay, a pier's
piles, a ship's side) takes the waves: they slam into it, run up it as a sheet and burst into
spray that billows on the wind (sim/waveSpray.js, drawn by render/waveSpray.js).

- *The waterline* (`findWaterline`): the solid cells at the still level with open sea beside
  them. The sea there is the empty cells of that layer joined to one open to the sky (so a
  basement dug below the sea level is not sea, and the water under a pier is). Grouped into
  segments ~1.5 m wide, each with its face's outward normal, its slope (how far the face stands
  back as it rises 1.5 m), the depth at its toe and its freeboard. Faces gentler than ~27° are
  beaches: their swash is the ocean's surf, not spray. Found once per place, again only when
  the voxels change (at most every 4 s).
- *The incoming wave* (`waveField`): the same eight Gerstner components the ocean draws and
  the boats ride (sim/buoyancy.js `waveSpectrum`), in the drawn waves' clock, so a burst comes
  when a crest you see reaches the face. They shoal as the ocean's do; their kinematics are
  those of water h deep: ω² = g k tanh(kh), the phase speed c = √(g/k · tanh(kh)), the
  surface's orbital velocity a ω / tanh(kh) (no faster than the crest, √(g h), in the shallows).
- *The impact* (`waveImpact`), when a crest is at a face: the water runs into it at its
  orbital velocity into the face, plus, for a wave that breaks (depth-limited, H ≈ 0.5–0.78 h;
  too steep, H/L ≈ 0.07–0.13; or a gale's crests breaking anyway, whitecaps), up to 0.7 of the
  crest's speed c. The momentum flux on the face ρ u² A (A the segment's width × H; up to ×3 for
  a breaker's slam): ~3 kPa from a 2.5 m swell in 6 m of water, ~220 kPa from a 5.5 m breaker.
  The run-up: Hunt's on a slope, R = H · min(ξ, 2.2), ξ = tan α / √(H / L₀) (the Iribarren
  number); on a steep face the flow is turned up it as a jet, (κ u)² / 2g with κ = 1.5–2.7 (the
  flip-through), up to 3 H more. A breaker on a sheer face throws water five wave heights up;
  the causeway's 1:1 rubble lets it run up and back. The sheet leaves the waterline at √(2 g R)
  and past ~3.5 m/s it tears into spray (a share by how hard it broke and how steep the face).
  Run-up over the face's top overtops: green water and a surge across what is behind.
- *The spray* (`SprayCloud`): parcels of drops of one radius each, thrown off the face with the
  sheet's speed: a jet going up the face at its full speed and bursting into drops and mist at
  its top; drops (0.2–3 mm) torn off along the sheet's height, up and out from the face; mist
  (10–150 µm). Gravity and drag (Schiller–Naumann C_d by the Reynolds number, integrated
  exactly over a step: the mist's response time is milliseconds); the wind (the air
  simulation's where it reaches, else the weather's over the sea by the log profile); eddies
  (curl noise: divergence-free, the mist follows them, the big drops do not); evaporation
  (d(r²)/dt = −2 D Δρᵥ / ρw, ventilated, down to the salt left in it). A 1 mm drop settles at
  ~7 m/s and is back on the sea in a second or two, splashing white; 40 µm mist settles at
  ~0.2 m/s, rides the wind hundreds of metres and dries to haze in ~15 s. Drops that hit a face
  wash down it as foam. Each parcel spreads (turbulent diffusion, σ² grows by 2K dt).
- *Drawn like flames, but water*: soft billboards whose density is domain-warped noise churning
  over their life, so the cloud billows, rises, spreads and fades. Their opacity is the optical
  thickness τ = N r² / σ² (N drops of radius r spread over σ): opaque white where it is thick, a
  grey-blue veil as it thins, a haze as it dries. Lit by the sun with forward scattering
  (Henyey–Greenstein, g = 0.75): a bright rim on the spray against the sun. With the sun low
  behind you the mist shows a rainbow (40.6–42.3° from the antisolar point, red outside). White
  water spreads round each face's base and where the drops fall back (render/ocean.js
  `setSprayFoam`). Near the camera only (a pool of 6 000 parcels, all of an impact's within
  60 m, fewer to 160 m); further off a few big billows; past 900 m nothing.
- *People*: in the shallows the waves' orbital velocity is in the current at a wader's feet
  (sim/wading.js `waterAtFeet`), and on low ground behind a face (the causeway) the overtopping
  surge is (its depth ~0.3 (R − Rc), its speed ~√(g (R − Rc)), falling off inland): past his
  footing's hold it knocks him down and carries him (`wadeForces`). Waist deep in 1.5 m of water
  a wave knocks a man over from H ≈ 0.95 m (a 7 s swell). Standing in the spray you get drops on
  your eyes (blurred beads on the screen, running down).
- *Sound* (audio/physics.js `waveImpactSound`, audio/sound.js `wave`): the boom of the slam (by
  its energy, lower the bigger, ~1 % of it as sound, late by the speed of sound far off), the
  hiss of the spray falling back (as long as it is up), the wash running off the face.

Costs (node, test/waveSpray.test.js): finding the waterline of a 60 × 50 m coast at 0.5 m
cells ~8–16 ms (once); the impacts ~0.15–0.2 ms a step (72 segments); the spray ~6–10 ms for a frame of
6 000 parcels with the wind, the eddies and the faces (fewer in practice: ~1 500–3 000 in a gale, ~2–7 ms a frame in the browser).

Try it: `?scenario=seaSpray` (a sea stack, a breakwater and a low causeway in a 20 m/s
onshore gale; `&walk=1` to walk out on the causeway). Weather › Wind: calm it and the spray
dies away (a calm sea throws none).

### On what floats: boats, a man in the surf, the debris

The boats are rigid bodies, not voxels on the waterline (sim/buoyancy.js, sim/boats.js; their
hidden voxels are left out of `findWaterline`), so each has its own waterline and meets the
waves itself (sim/hullSpray.js, drawn by the same render/waveSpray.js):

- *Its waterline* (`hullLine`): the hull's outline at its design waterline in its own frame
  (its half-breadth there, sim/buoyancy.js), cut into segments ~0.6 m long down each side (at
  most 16 a side) and a transom where one is in the water. Each: its outward normal, its length,
  its freeboard (the sheer over the waterline), its flare (the side's slope there), the bow's.
- *A crest against it*: every step, each segment in the body's pose now (heave, roll, pitch,
  yaw), and the water's height there on the same surface the body floats on: how far it stands
  up the side, d. A boat that rides the waves keeps d nearly still; at each top of d the rise
  since the trough is the wave it meets. The water runs into it at the waves' orbital velocity
  less the side's own (its displacement over the step: the body's velocity and its turning,
  heaving, rolling), and rises up it at d's rate. Besides, a gale breaks a share of its crests
  (whitecaps: none under ~6 m/s, 80 % past 18: `pBreak`; on the open sea they cover ~10 % of it): a breaking crest reaching the windward side
  brings its own height and its speed c however the boat rides.
- *The impact* (`hullImpact`): the face's (`waveImpact`: the slam ρu²A, breaking, the energy),
  and up the side the faster of the blow across it turned up as a sheet, (κ u)²/2g with κ =
  1.2–2.4 (a hull gives: less than on a quay), and the water rising up a flared or round side
  thrown off it as a jet (Wagner: a wedge entering at V with deadrise β throws its spray root at
  π/2 · V · cot β); torn into spray past ~3.5 m/s. Over the gunwale (its freeboard in this pose:
  the low side of a heeled boat less) it is *green water*: the sheet (~0.3 (R − F) deep at
  ~√(g (R − F)) for 2 √(2 (R − F)/g), on average half its peak flow) comes aboard
  (sim/buoyancy.js's water aboard: its weight, its free surface sloshing, run out again over a
  low gunwale), and the people near it are wet (`who.wet` 0..1), pushed
  (`who.greenWater`: its speed, its force; their weight slides with it up to ~25 cm).
- *The blow on the boat*: the crest's water over the segment stopped at its speed across the
  side (half reflected, a breaker more) is an impulse on its sway and surge, about its centre of
  mass (roll from the waterline under G, yaw), a breaker's lift on a flare. Only the dynamic
  blow: the wave's heave and roll are buoyancy's own. Bounded: a step's blows change the hull at
  most by ~8 % of the water's speed at it (±0.15 rad/s in roll, pitch, yaw).
- *Its own motion*: under way the bow wave climbs the stem and peels off as a sheet (past
  Fn = V/√(gL) ~0.3; a planing hull's whisker spray), ~0.1 ρ V T² kg/s a side, thrown out and
  up (~35–45°) at V·(0.75–1.1), its root moving aft as it gets up to planing, more when the bow also rises and
  falls in a sea. *Slamming*: the forefoot (0.15 L aft of the stem) out of the water and back in
  faster than Ochi's threshold 0.093 √(gL) (at least 1.2 m/s): a burst ~2 B (v − 0.7 v_th)² kg
  and the bow lifted (the added mass stopped at v, at most 30 % of its closing speed: buoyancy
  does the rest). *Wake*: white water astern every 0.35 s under way (the ocean's foam), the
  prop's wash. *Oars* and the canoe's *paddle*: a splash where each blade goes in and comes out
  (the oars' catch and release, sim/boats.js) and a ring on the water (sim/wading.js `ring`).
- *A man in the surf* (sim/wading.js `wade`): at each crest that reaches him a splash off his
  body (`bodySplash`: the face's impact on a 0.45 m wide body; nothing in a calm). *The debris
  afloat* (physics/simPhysics.js chunks: a crate, a barrel, a plank), near the eye: the same.
- *The weather*: the waves are the weather's (`seaWaves`, worked out again whenever the wind or
  the chop changes: set the wind in the Weather panel and the sea, the static faces' spray and
  the boats' all follow it), the spray goes downwind with the air, the whitecaps by the wind.

Calm and at rest a boat throws nothing (a 6 m launch: no side impacts, 0 kg). Lying to in a
rising wind (beam on, on the quarter and bow on, 30 s each): 3 m/s (Hs 0.4 m) no side impacts
and 2 kg (a slap or two off the bow), 7 m/s (Hs 1.4 m) 5 and 50 kg, 10 m/s (Hs 2.3 m) 10 and
330 kg, 14 m/s (Hs 2.9 m) 20 and ~2 t; the blows on it ~4, 4, 42, 160 kN·s. Under way in a calm
the bow throws ~0.9 kg/s at 2.9 m/s, ~3.9 at 3.9 m/s, ~22 at 6.2 m/s (a 30 kW launch); into a
head sea it slams more often than lying to in the same sea. A deep-laden
open boat with 0.5 m of side in 8 m/s takes green water and its people get wet; a 1 m side does
not. A 6 m open launch lying beam on in 14 m/s takes ~1 m³ in two minutes and stays upright; in a
breaking 20 m/s gale (~80 % of the crests break on it at full height, each dumping 0.5–2 m³
aboard) beam on the breakers fill it and roll it over, in ~10–65 s; head to the sea
it rides it out nearly dry (test/boatStability.test.js; its stability: physics-and-sound.md).

Level of detail and costs (node, test/hullSpray.test.js): a boat farther than 220 m from the
eye is worked out every other step on half its segments, its impacts marked coarse (white
water only, no parcels), its own spray not made; past 900 m nothing. The boats' parcels come
out of the spray's one pool of 6 000, at most 45 % of it. Eight 6 m boats in a 16 m/s storm:
~55–80 segments a step, ~0.2–1 ms a step, their spray ~0.4–4.7 ms a frame (~300–600 parcels;
the slower figures on a loaded machine). In the browser (the seaSpray scene, two boats in the
gale) the boats' step ~0.1–1.5 ms, the whole spray 2–10 ms a frame with 1 000–2 300 parcels.

Try it: `?scenario=seaSpray`: a launch moored off the stack, two aboard, and a motor launch
running up and down past it; `&wind=1` for a calm (the launch's bow still throws its sheet
under way), `&wind=12` a fresh gale. In the full 20 m/s gale the moored launch lies head to the sea on its
line and rides it out; the motor launch, beam on to the breakers on its turns, can be filled and
rolled over.

## Shaken water and blown leaves: rotor wash, a jet's pass, blasts in the water (sim/shake.js; PLAN3 CY)

The shake field ([physics-and-sound.md](physics-and-sound.md#vibration-and-pressure-waves-simshakejs-plan3-cy))
on the water and the plants:

- **Ripples**: the ground's tremble under still water: fine rings from each source and the standing
  ripples of the shaken water, as strong as the PPV there (`uWShake`, render/waterOptics.js
  `wShakeRipples`, inside `wSplashRings`, so the sea, the inland water and the voxel water draw them;
  the rain puddles add them to their rain rings). A tank going by sets a pond shivering; a blast's wave
  crosses it.
- **Rotor wash on water**: a helicopter within four rotor radii of the water blows a ring of spray out
  from just beyond its disc (drops torn off and flung out, the mist they make blown further:
  render/shakeFx.js `spawnWash`, into the splashes' particle pool of render/cetaceans.js), ripples
  running out every half second, a disc of white water under it. A jet under 30 m over the water leaves
  a trail of spray.
- **A blast in the water** (a shell, a bomb, a depth charge; `explode` or `battleBlast` with its point
  in or just over the water): the dome (the surface lifted white over it, render/shakeFx.js, a quarter
  of a second and more the deeper), the plume through it (drops thrown up to ~9 W^¼ m and falling back,
  mist off its top and a base surge round its foot), the rings (a long one that runs on to the shore, a
  short steep one), the foam, the whump; the fish within its reach stunned, drifting up still for up to
  a minute, the schools round it scattered (sim/fishSchool.js); the waves reaching the shore throw foam
  and spray up the beach there.
- **The plants**: the field's four strongest sources near the eye go to the grass, the fur of blades
  and the trees' shaders (`SHAKE_GLSL`: `shkLean`, the push out from a rotor's wash, a jet's wake or a
  blast's front, gusting, springing back; `shkTrem`, the leaves shivering and the blades quivering with
  the ground). The air's push is also in `airAt`, so the gust strips leaves, the litter on the ground
  is whirled up (sim/foliage.js) and dry sand blown (sim/sand.js) under a hovering helicopter.
- Scenes: `?scenario=shakeLand` (a tank past a pond among trees), `?scenario=shakeSea` (a helicopter
  hovering off a beach; `&blast=x,y,z,energy` under the sea level for a charge in the water).

## Tsunamis, tornadoes and dust devils, meteor showers and comets (PLAN3 CZ)

Nature's forces ([sim/nature.js](../../src/sim/nature.js): started from the Story, the Terrain
editor's 🌋 Nature's forces or `natureAction`; nothing while none is on). Earthquakes and meteor
strikes are in [physics-and-sound.md](physics-and-sound.md#earthquakes-and-meteor-strikes-simquakejs-simmeteorsjs-plan3-cz).

**A tsunami** ([sim/tsunami.js](../../src/sim/tsunami.js)) `{ tsunami: { height (m over the mean
sea level at the shore), from: [x, z], delay } }`, or an undersea quake of M 6.5 or more, on the
world's sea (w.sea; its way from where it comes, or from the sea's columns to the land's):

- **draw**: the trough first (a leading depression): the sea's level falls by ~0.7 of the height over
  18 s (`w.seaSurge`, added to the tide by sim/seaState.js: the ocean, the boats, the run-off's sea
  columns all follow), baring the seabed of the shallows; the people who see it run for high ground;
- **run**: the crest comes in as a bore, its front at √(g·(d + A)) over the sea and ~1.4·√(g·A)
  slowing up the land; behind it the water stands at the run-up line, A over the mean level at the
  shore falling off inland over 45 m of flat ground per metre of height, its crest at the front; it
  floods only what is lower than that line and joined to the sea through flooded ground (a flood
  fill from the sea's own columns: a hollow behind a ridge higher than the wave stays dry); the sea
  itself set up by half the height;
- **hold, drain**: 6 s at its height, then 40 s running back out (the flow reversed); what stays in
  the hollows (up to 0.3 m) and a wet film is handed to the run-off sheet (sim/rainPuddles.js,
  sim/runoff.js), which runs it on down to the sea or soaks it away.

The flood per column (`T.depth`, `T.speed`: + inland) is read by `floodAt(w, x, z)`. It sweeps people
off their feet past d·u ≈ 0.6 m²/s (or 1.4 m deep) and carries them; loose things under 400 kg float
with it; boats ride the sea's level and are carried inland on the flood and left aground where it
leaves them; what is built near its front breaks past the flow's momentum flux d·u² (wood ~8 m³/s²,
brick 25, concrete 60): thrown along with it. Drawn by render/natureFx.js: the water over the land
at its depth (a heightfield, brown-green with silt, white where it runs fast and shallow: the bore's
front, the broken water); the sea drawn back is the ocean at its level.

**A tornado** ([sim/tornado.js](../../src/sim/tornado.js)) `{ tornado: { at, strength (EF 0..5),
heading, travel, life, radius } }` and **a dust devil** (`{ dustDevil: { at } }`, or by itself):
a wind hose (sim/stirrers.js, the water vortex's kin in the air: a Lamb–Oseen vortex, inflow along the
ground, an updraft in its core) put into `w.stirrers`, so it is in the air model's velocities
(sim/air.js `stirAir`): the fire, the smoke and the hot gas follow it, and everything that reads
sim/airAt.js (the foliage, the litter, the sand, the flames' lean) feels it. Its funnel of dust and
condensation is render/stirrers.js's.

- **Strength**: the Enhanced Fujita scale's 3-second gusts round its core: EF0 33 m/s (core 15 m)
  … EF5 95 m/s (55 m); a dust devil 12 m/s round a 2–4 m core, 25–55 m high.
- **Path**: a heading that wanders (a random walk) and drifts with the weather's wind, at 12 m/s (a
  dust devil 3), spinning up over 4 s and dying over its last 8; gone when it leaves the world.
- **What it takes up**: drag ½·ρ·C_d·A·u² (and its updraft's under it) against the weight: a man (80
  kg, 0.7 m², C_d 1.2) is dragged off his feet past ~30 m/s and lifted past ~35, a car (1.5 t, 4 m²,
  0.8) slides past ~50 and is lifted past ~65 (the EF scale's "heavy cars lifted" at EF3), a lorry or a
  tank hardly ever. Lifted, a man goes round with it and up for 2.5–5.5 s, then is thrown out along
  the wind (a body in the air: sim/thrown.js, his landing his harm); a car comes down crashed where its
  throw takes it. Light loose things are whirled by sim/stirrers.js (the same drag, against their
  weight): a crate goes up, a drum stays.
- **Damage**: four times a second the columns under it and round it (1.6 core radii): what is built
  and the trees' crowns past what each stands (`TORNADO.cap`: leaves 22 m/s, shingles 35, timber 48,
  brick 70, concrete 90, steel 110) torn off and thrown with the wind; dust whipped up.
- **People** near it run from it, away and into the open.
- **Dust devils** by themselves: on a hot (≥ 30 °C), dry (humidity ≤ 0.35), sunny, still (≤ 6 m/s)
  afternoon (11–18 h), over dry bare ground (sand, soil, ash), a chance every 5 s, two at most.

**Meteor showers and comets** ([sim/meteors.js](../../src/sim/meteors.js), the sky's own visual
meteors being sim/nightSky.js's): a shower `{ meteorShower: { duration (s), rate (a minute), strikes,
radiant: { az, alt } } }` sends streaks across the sky away from its radiant (drawn by
render/natureFx.js on the sky round the eye) and, rarely (`strikes` over its whole length), one that
reaches the ground: a strike (physics-and-sound.md). A comet `{ comet: { az, alt, tail (°) } }`
(`false`: gone) stands in the sky (sim/nightSky.js `cometDir`); its tails point away from the sun
(`cometTail`: the sunlight and the solar wind push the dust and the gas straight back from it, so on
the sky the tail runs along the great circle from the sun through the head, beyond it): a narrow blue
ion tail and a broader yellow-white dust tail curving to one side, shown as the sky darkens.

- **Tests**: [test/nature.test.js](../../test/nature.test.js) (a tsunami drawing back, baring the
  seabed, flooding by the ground's height, not past a ridge, sweeping a man inland, draining, leaving
  the hollows to the run-off; an undersea quake's tsunami; a tornado lifting and throwing a man, not a
  lorry, a crate, not a drum; tearing up a shed; a comet's tail away from the sun; the Story's actions).

## Moving through water: bow waves, wakes, splashes; blood in the water (sim/waterWake.js, sim/bloodWater.js; PLAN3 DD)

**Bodies moving through the water** ([sim/waterWake.js](../../src/sim/waterWake.js)):

- **One wave field round the eye** (`w.wake`): 160² cells of 0.25 m (40 m across) where the camera
  looks (`w.wakeFocus`, set by render/waterFx.js; in node round the first body moving in the water),
  holding the surface's rise η over whatever water lies there: a pond's or a river's voxels, the
  run-off's sheet (sim/rainPuddles.js), the sea (`waterDepthAt`). It steps shallow water's linear wave
  equation η_tt = c²∇²η − γη_t with c = √(g·min(h, 0.26 m)) by the depth there: the shallows slow the
  waves (they bend towards the bank), a sheet a centimetre deep damps them in tenths of a second. A bank
  is a wall (the wave turned back) whose water is damped: a little of a wave comes back off it, most dies
  on it. The field's edges are a sponge. It follows the eye (whole cells, the waves kept) when it moves
  6 m, reads its depths again every 4 s.
- **The bodies** (`wakeBody`): a man wading, running or swimming (from sim/wading.js `wade`, so the
  agents and you: `manInWater`; running through a puddle too), a car, truck or tank in a ford (w.cars),
  a boat under way (w.floats). Each step the water in front of it is held up to its **bow wave**, a share
  of the stagnation head V²/2g (`bowWave`: 0.28 for a blunt body, 0.4 of that for a boat's fine bow), no
  more than 0.6 of the depth nor its own height, and the water behind it drawn down (the stern's
  trough), over its beam and length; the faster, the harder it is held (its shape moves on at V).
- **The wake**: faster than the waves (V > c) the waves it sheds fall behind it in a V of half angle
  asin(c/V), narrower the faster and the shallower: a runner at 4 m/s in 0.4 m of water ~24–28°, at
  6 m/s ~18°; in 0.1 m ~15°. Slower, rings run out ahead of it (a walk). (`wakeHalfAngle` has
  Havelock's angle for reference: Kelvin's 19.47° in deep water, opening to 90° as V/√(gh) nears 1,
  asin(√(gh)/V) past it.)
- **Splashes** by speed: a runner's feet at each stride (`legSplash`: none at a walk under 1.3 m/s; the
  crown's strength, the mass and the speed it is thrown up at growing with V, most at shin depth, less
  ankle deep, his legs pushing through waist deep); a swimmer's arm at each stroke (`armSplash`); a
  sheet of spray off each side of a vehicle's wheels or tracks (`wheelSheet`: ρ·width·depth·V a second,
  a share thrown up at ~0.55 V and out at 0.35 V; a track wider than a tyre). Into the existing pools:
  the splashes' crowns (w.splashFx, render/cetaceans.js) and the spray (w.waveImpacts 'splash',
  render/waveSpray.js). The wading rings (w.wadeRings, PLAN3 R) and the slosh go on as before.
- **Drawn** ([render/waterFx.js](../../src/render/waterFx.js)): the field as a float texture
  (uWWake, uWWakeBox) uploaded when it has stepped; every water's vertices rise by it (a real height:
  render/waterSurface.js's ponds and rivers, render/rainPuddles.js's sheet, render/ocean.js's sea near
  the eye) and its slope tilts their normals (`wWakeSlope`; both it and the blood read in the vertex shader, WAKE_GLSL `wWakeVary`, and handed on as a varying, so the fragment shaders, near their 16 texture units, take none more), so the mirror, the
  refraction and the glint all bend with it.
- **Costs**: nothing while nobody moves in the water (a body standing still makes no field; the field
  stops stepping 6 s after the last one moved and is let go after 30). Live, ~0.25–0.3 ms a step
  (node, test/waterWake.test.js), ~0.4 MB; its depths read again ~5 ms (every 4 s or 6 m of the eye).

**Blood in the water** ([sim/bloodWater.js](../../src/sim/bloodWater.js)):

- **In**: a drop of blood (sim/wounds.js, not wine or oil) falling into a pond, a river, the sea or a
  puddle; a wounded man's wound under the water (wading, swimming, a body in it) bleeds straight into it
  (`bleedIntoWater`, 12 ml a drop).
- **The field** (`w.bloodWater`): tiles of 16² cells of 0.5 m (8 m), made where the blood is and goes,
  let go where it has thinned away: nothing at all with no blood about. Each cell holds the blood over
  its square metre (l/m², mixed down through the water).
- **Carried and spread** every 0.2 s (finite volumes, so none is made or lost on the way; sub-steps
  under the Courant and diffusion limits): by the water's current (a river's, sim/river.js; a
  whirlpool's; on open water a drift of 3 % of the wind), by its eddies (K = 0.01 + 0.15·|u|·h +
  0.06·Hs m²/s: a still pond spreads a cloud a metre or so in a minute, a river ten times that), never
  onto the land (a bank holds it). A river at 0.8 m/s carries 2 l 32 m downstream in 40 s, ~4 m across.
- **Fading**: its red cells settle and it breaks down (900 s); a tile whose blood is everywhere under
  10 µl/m² is let go.
- **Its colour** (render/waterOptics.js `wBloodTint`, from a 128² texture of 0.5 m round the eye laid
  four times a second while there is any): haemoglobin takes the green and blue out of the light going
  down and back up (whole blood ~200, 28 000, 15 000 /m in red, green, blue, by the blood over each square
  metre), its cells scatter a dark red back: pink where thin, dark red where thick, on the ponds' and
  rivers' body and the bed seen through them, the sea's colour and the floor through it, the puddles.
- **Costs**: ~0.7 ms a step (every 0.2 s) for a cloud of 13 tiles carried down a river (node), up to
  ~4 ms when its tiles' water is read again (every 3 s).
- **Tests**: [test/bloodWater.test.js](../../test/bloodWater.test.js) (a cloud in a still pond spreading,
  thinning, all kept until it fades, held by the banks, gone in the end; a river carrying it downstream
  at its speed and spreading it more; a wounded man in the water and a drop falling in; wine not;
  nothing without blood), [test/waterWake.test.js](../../test/waterWake.test.js) (the V's angle by speed
  and depth near asin(c/V), Havelock's; the bow wave by speed and depth, the trough; a ring reflecting a
  little off a bank; splashes by speed; a man running through a ford: his bow wave, his wake to the side,
  his feet splashing, a walk none; a car's sheets and bow wave; no field on dry land, let go when idle).

## Reflection and refraction

Water's surface works as the glass does (render/windows.js), with water's own index, n = 1.333
(render/waterOptics.js `fresnel`, `apparentDepth`; `WATER_SURFACE_GLSL` in the shaders):

- **Fresnel**: the share reflected by the full Fresnel equations (the mean of the s- and
  p-polarised reflectances), ~2 % looking straight down, ~6 % at 60°, a third at 80°, all of it
  at a grazing look; the rest goes into the water. Shallow water is clear seen from above and a
  mirror seen low across it. From under the water the surface mirrors everything past the
  critical angle (48.6°).
- **Reflection of the scene** (render/waterMirror.js): the scene drawn again from the camera
  mirrored in the water's level, at half resolution, with nothing below that level drawn (the
  near plane made the water's plane: oblique clipping). One level a frame, shared: the sea when
  there is one, else the pond, river or puddles that fill most of the view, and every water
  within ~0.6 m of it (a puddle a little higher looks it up where its line of sight meets that
  level); others mirror the sky's colour. The ripples (the wind's, the rain's rings, the rings of
  someone wading) swing the reflected ray by their slope.
- **Refraction**: as the first water is drawn, the scene drawn so far (the bed, the banks, the
  legs of whoever wades, the stones) is copied, colour and depth; the water looks it up where the
  ray bent by Snell's law reaches the bed. The bed looks nearer than it is (depth/1.333 looking
  down, depth·cosθi/(n·cosθt) at a slant) and shifts with every ripple. Ponds and rivers then dim
  and tint it over the light's path down to it and back up (the sun's ray and the line of sight,
  both bent steeper in the water), lay the caustics on it, and scatter the water's own colour
  in front; under a pond's surface its water voxels are not drawn, the bed is. The sea's floor
  is tinted for its depth already (addUnderwater) and is only bent. Something nearer than the
  water at the point looked up (a leg in front) is not taken for the bed. Puddles are a few
  centimetres deep: the bend is less than a pixel, the ground under them is drawn as it is.
- **Cost**: the mirror only covers the part of the screen the water does (the mirrored camera's
  view narrowed to it), is not drawn when no water is in view, and does not draw the shadows
  again; the copy is a blit. The refraction is taken where the scene is drawn into a texture in
  linear light (with ambient occlusion or volumetric smoke: full quality); drawn straight to the
  screen (lower quality steps), the water shows its own colour over its bed as before.
  Graphics › **Water reflections**: *off* (the sky's colour, nothing seen through), *sky only*
  (the refraction), *planar* (both; the default).
- **A NaN under the water draws it black**: the water shows the copy as it is, so a surface whose
  light comes out NaN under the water (unseen on the screen, the water covers it) draws the water
  black. The voxel surface blends a triangle's layers by weights up to 5^32 at a pane's corner, and
  water's layer is glass: the bed against the water is such a triangle. Their normals' sum is
  scaled by the weights' total before it is normalized, else its squared length passes the float's
  range (render/pbr.js pbrMain; from 5594fb70 every pond and stream drew black until branch
  `blackWater`). A black water: read the copy (WaterMirror.behind) for NaN before the water's shader.

## One engine: the water (PLAN3 DU)

The water was drawn and simulated by about a dozen pieces, so a fix in one scene did not reach the others
(the old TODO's "One engine for all scenes", now [the engine plan](../plans/engine-plan.md#one-engine)): the wakes and splashes worked on rainyYard's pond, while the
armour range's pond was blocky and the tank drove through it without a wave or a splash. The audit
(2026-12-03):

| Piece | What it does | Scenes | Overlap, and now |
|---|---|---|---|
| render/waterOptics.js | the optics of natural water as GLSL (`WATER_GLSL` absorption, scattering, turbidity, caustics, glint, Fresnel; `WATER_SURFACE_GLSL` reflection and refraction; `WAKE_GLSL` the wave field's height and slope, the blood) | every water | already the one shader; kept |
| render/waterSurface.js | `WATER_UNIFORMS` (the sun, the weather's water, the wake and blood textures, the rings, the mirror); `addUnderwater` (floors seen through the sea); `InlandWaterRenderer` (ponds, lakes, canals, rivers' voxel water) | every scene with voxel water | the inland sheet was a quad per voxel column: on a 1 m world a pond in 1 m steps and the bow waves read at 1 m; a vehicle standing in it cut a hole. Now subdivided to ~0.25 m, its outline rounded off the voxels' steps, a hull seen through (below) |
| render/ocean.js, render/oceanShore.js | the sea: Gerstner waves by the sea state, the shore's wave (shoaling, refraction, breaking), the swash up the sand (DL) | the sea scenes | the same optics and wake (`WAKE_GLSL`); kept |
| render/rainPuddles.js, render/puddleWaves.js | the rain's water on the ground (sim/rainPuddles.js) as a sheet; near the eye its ripples as a GPU wave field | rainy scenes | the same optics and wake; kept (the puddle's fine ripples are the wake field's scale below 0.25 m) |
| render/puddles.js | water spilled on floors (sim/water.js `w.runoff`: hoses, sprinklers, a breach) as flat blue instanced quads, not the shared shader | fire scenes | a duplicate left (see Left) |
| render/waterMirror.js | the planar mirror and the copy of the scene behind the water (refraction), one level a frame, by tier | every water | the one optics path; kept |
| render/waterFx.js | uploads the wake field and the blood tiles as textures | every water | the one interaction layer's drawing; kept |
| render/waveSpray.js (+ sim/waveSpray.js, sim/hullSpray.js) | spray as a lit volume of soft billboards: waves on rocks and walls, a boat's bow, a vehicle's sheet off its wheels, a runner's feet | the sea, fords | the one spray path; the new entry's sheet goes in it too |
| render/cetaceans.js (+ sim/cetaceans.js `splashAt`) | the crown of drops, the foam, the rings, the sound of a body hitting the water (dolphins, whales, the kraken) | the sea | now the splash of everything going in (`intoWater`) |
| render/spray.js | the extinguishers' and hoses' jets (points) | fire scenes | a jet, not a water body: left |
| render/waterworks.js (+ sim/river.js) | the waterfall's sheet, its mist, the river's flow, the wheels | island, mill | the river's current is the water model's flow (`waterBody(...).flow`) |
| render/shore.js | marram, wrack and shells on a beach | dunes | not water: left |
| sim/seaState.js | the sea by its floor, the wind and the moon (fetch, shoaling, refraction, breakers, the tide, the swash) | the sea | the waves of the water model's `sea` kind |
| sim/rainPuddles.js, sim/runoff.js, sim/openWater.js | the rain's water on the ground, its run-off and rills, evaporation | rain, the valley | the water model's `puddle` and `sheet` kinds |
| sim/waterWake.js | the wave field round the eye (bow waves, wakes, splashes of men, cars, tanks, boats) | every water | the one interaction layer; its `waterDepthAt` now an adapter of the model, so it finds the water under a hull |
| sim/bloodWater.js | blood in the water, carried and spread | every water | through the same field and textures; kept |
| sim/wading.js | the forces on a man wading, his rings (`w.wadeRings`, 16 a frame) and his strides' splashes | every water | the rings are older than the wake field and drawn beside it (see Left) |
| sim/tankCrush.js | a tank's bow: rings and a body splash (`wading.js ring`, `hullSpray.js bodySplash`) and the water's drag | armour range | the tank's waves and sheets now come from the shared layer as every vehicle's (its own rings left: the vehicles' file) |
| water lookups: sim/seaLife.js `waterColumn`, sim/cetaceans.js `seaAt`, sim/shake.js `waterAt`, sim/stirrers.js `waterSurfaceAt`, physics/forces.js `waterLevelOfWorld`, walk/walk.js `waterAt` | "is there water here, how deep" each its own way (seaAt and the wake field stopped at a tank's top voxel: no water under a hull) | | **sim/waterBody.js** `waterBody`, the one model; the wake field and the physics bodies use it (the others left: see Left) |
| physics/forces.js `buoyancy` | Archimedes over a body's sample points, the water's drag (debris, crates, vehicles in the shared physics world) | everywhere | now with `onEnter`: a body meeting the water falls in through `intoWater` |

### The model: sim/waterBody.js

`waterBody(w, x, z, { flow, own, from })` → `{ kind, surface, bed, depth, flow [vx, vz], open, mat }` or null.
One code path for every water; the kinds differ by size, depth and flow: `sea` (at the sea's level, `open` past
the world's edge, deepening outwards), `lake` (standing, deeper than `LAKE_DEPTH` 3 m), `pond`, `river` (the
same column running faster than `RIVER_FLOW` 0.15 m/s: sim/river.js, a whirlpool), `puddle` and `sheet` (the
rain's water on the ground, sim/rainPuddles.js), `spill` (water on a floor, sim/water.js `w.runoff`). A
vehicle's or a boat's own voxels in a column are seen through (`own`: `w.carOwners`, the floats'), and where a
hull stands where the water was the level round it (within ~4 m) is taken: a tank wading a pond is in the pond.
`flow: false` skips the current (the wave field's layout, 25 600 reads every 4 s).

### Going into the water: one interaction layer

- **Moving through it** (as before, PLAN3 DD): `wakeBody` presses a body's bow wave and trough into the wave
  field (sim/waterWake.js), `stepWaterFx` does every car, truck and tank in a ford and every boat under way, the
  wading men theirs (sim/wading.js `manInWater`). The armour range's tank had none: the field read its pond
  through `seaAt`, which stopped at the tank's top voxel. Through `waterBody` it now finds the pond under its
  hull: its bow wave (0.19 m in node), the sheets off its tracks, the crowns.
- **Falling in** (`intoWater(w, { p, v, L, mass, air, flat })`): the splash and crown by the speed down and the
  size (sim/cetaceans.js `splashAt`: S = v·L^¾·flat, its ring, foam and sound); the cavity (`cavityOf`: about
  the body's size wide, 0.3·L·√Fr + 0.2·L deep, Fr = v²/gL, no deeper than the water) pressed into the wave
  field as a hole with its rim (`pressCavity`), which the field closes and sends out as rings on every water
  drawn; a sheet of spray off a hard flat entry; the air taken down (its own, and ~4 % of the cavity's volume
  trapped as it closes) as bubbles. Entries within 1 m and 0.25 s are one splash (a ragdoll's limbs, a crate's
  corners).
- **Down and back up** (`plungeStep`, `startPlunge`, `stepPlunge`): gravity, Archimedes' lift by the share of
  the body under (its height against the surface), the drag ½·ρ·Cd·A·|v|·v (semi-implicit), the water dragged
  along (added mass, half its volume's), at the surface a heave damping (the waves it makes carry it away). A
  man's volume (`manVolume`): his body at 1010 kg/m³, a breath held (4 l), the air in his clothes (3 l), his
  kit's own lift (ai/dive.js `buoyancy` less the lungs': armour and a pack below 0, a life vest +15 kg). In
  his clothes he goes down a metre or two from a 5 m fall and comes up afloat with ~90 % of him under; in
  armour he sinks to the bed; in a vest he floats higher. The air in his clothes seeps out as he goes down.
- **Bubbles** (`w.bubbles`, `bubbleBurst`, `stepBubbles`; drawn by render/bubbles.js): up to 800, each rising
  at its terminal speed by its size (`bubbleRise`, Clift, Grace & Weber: ~0.1 m/s at 1 mm, ~0.25-0.3 for
  2-15 mm wobbling ellipsoids, 0.71·√(g·d) for the caps), growing as the pressure falls (Boyle), zigzagging,
  bursting at the surface (a fleck of foam into `w.splashFoam`), the big caps breaking up, carried by the
  current where they were let go; a scuba diver's breath out a burst every few seconds (`exhale`: the squad's
  `m.bubbles`, yours). Drawn as opaque points before the water, so
  the water's refraction shows them through the surface, bent and tinted as the bed is.
- **Who goes in**: a man thrown (a blast, a throw: sim/thrown.js) over water deep enough (`PLUNGE.minDepth`
  0.9 m) no longer lands on its bed: he plunges (`m.plunge`, `stepPlunges`), his feet under his middle, until
  the swimming takes him (he is wet: `m.gearWet`); into shallower water he lands on its bed, with the splash;
  water is no floor to a thrown man (sim/thrown.js `thrownHost`); you, walking or falling off a height (more than a metre)
  into deep water, fall through the air, go in with the splash and come back up (walk/walk.js); a ragdoll's
  limbs (sim/bodyRagdoll.js) and the debris, crates and vehicles of the shared physics world
  (physics/simPhysics.js) get Archimedes and the drag and splash going in (`waterForces`, `bodyEnters`).

### The surface: one renderer, by tier

The sea (render/ocean.js), the inland water (render/waterSurface.js `InlandWaterRenderer`) and the rain's water
(render/rainPuddles.js) all draw with the one optics (render/waterOptics.js) and read the one wave field and the
blood; the reflection and refraction by tier (render/waterMirror.js `WATER_REFLECTIONS`, render/quality.js). The
inland sheet now:

- each voxel column's water in S × S quads, S = h / 0.25 (4 on a 1 m world, 2 at 0.5 m, 1 at 0.25), fewer when
  more than 48 000 quads would be drawn: the wave field's bow waves, wakes and rings (0.25 m cells) are a real
  height at its vertices;
- its outline rounded off the voxels' steps: each corner's coverage (the share of the four columns round it
  that are water at its level), bilinear across the quads; the water ends where it is a half (`vIWE > 1`
  discarded), so a stair of columns along a slanting bank is drawn as the slant, a convex corner cut round; the
  bank's columns at its level or higher carry the sheet where the outline crosses them, under their ground; the
  edge still fades into the scene behind it where the refraction is on;
- a vehicle or a boat standing in it seen through (the water under and round the hull, not a hole), and past
  the air a vehicle has just left (its column's top not yet lowered);
- a pond's bank above the water is the ground it was dug in (models/terrain.js: the 'water' surface's mud only
  up to max(0.3 m, 0.6 of a voxel) over its level), not a mud ring in the voxels' squares up its whole hollow;
- water of the scene's own under the sea's level is the sea's (`drownedBySea`, PLAN3 FO: a river's mouth, a
  plain's channel at a spring tide's high water): not drawn, the sea's surface is (render/ocean.js finds the bed
  under it); drawn, it lay under the sea's as a grey see-through plane with the channel's V in it (terrainWater at
  high tide). A ship's own sea (its hull's box) keeps what floods in it; the sheet is made again as the tide moves
  by 5 cm.

The sea's and the swash's (DL leftovers): the run-down cut at its ragged front everywhere in the swash band
(cut only above −0.2 m, the edge was that depth's contour: a straight line along the beach in a backwash
frame); the swash's ground (render/ocean.js `groundElevation`) smoothed across the waterline, land and water
together (the front, crossing the jump from the water's depth to the land's top at its low heights, filled the
sand in the waterline's squares); the water's value noise hashed without `sin` (render/ocean.js `oHash`,
oceanShore.js `swHash`, waterOptics.js `wHash`, puddleWaves.js, waveSpray.js: sin of a large argument loses its
digits on the GPU, the foam in squares far from the origin: seaSpray's "square foam").

### Breath bubbles that give a diver away (PLAN3 EO)

(Branch `diverBubbles`; [PLAN3 EO](../plans/PLAN3.md#phase-eo--breath-bubbles-that-give-a-diver-away).)
The air a man lets go under water as he breathes, risen to the surface as a patch of foam rings that those
looking at the water may notice. On the bubbles above (sim/waterBody.js: no system of its own), the one
surface's shader and the one perception.

- **What he lets go** (`breathOut(w, st, p, dt, o)`, `BREATH`): o `{ kind, effort (0..1.5), depth, surface,
  rising, held, leak, seal, purge }`, the same for an agent (ai/swim.js sets `m.breathOut` each step under water,
  `breathState`; the simulation lets it out: sim/simulation.js) and for you (walk/walk.js):
  - *open circuit* (a scuba set; your firefighter's cylinder too): his whole breath every breath, 12 a minute of
    ~1 l resting, ~26 of ~2.2 l working hard; the same lungful deeper holds (1 + d/10.33) times the air
    (`surfaceLitres`): a bigger boil, a wider patch;
  - *a held breath*: nothing until the urge (40 % of his breath used), then a trickle (~0.035 l/s, more
    working), and a burst of ~1.8 l blown out on his way up shallower than 3 m (to breathe in at once);
  - *a rebreather*: nothing, but for a leak (`m.diveGas.leak` 0..1: 0.1 l/s at 1), its loop (6 l) vented as
    it expands on the way up (6·Δd/(10.33 + d) l), a purge (`m.purge`: half the loop at once) and a puff past a
    bad seal (`kit.badSeal`) each breath;
  - a man held under by his load holds his breath the same way, his last air going as he drowns.
- **Its plume and the patch** (`releaseAir`, `stepBubblePatches`; the numbers and the pure rules in
  sim/bubblePatches.js, which the senses read too: `PATCH`, `patchRadius`, `patchShow`, `surfaceClutter`,
  `patchOf`): each release rises as a plume carried by the current (`w.bubblePlumes`, at most 96), its big
  bubbles leading at `PATCH.rise` 0.45 m/s, and boils up after depth / rise s (6 s from 2.7 m) as a patch
  (`w.bubblePatches`, at most 32: the oldest dropped) of radius 0.25 + 0.12·depth + 0.12·√litres m; a plume of
  the same man surfacing within 0.9 of a live patch's radius feeds it (a still diver keeps one boiling), else it
  starts a new one (a swimming diver leaves a trail of them). A patch shows by its air of late (`amt`, decaying
  over 2.5 s; full at 2.5 l) and boils 2 s + 0.4 s a metre of depth after its last feed (the small bubbles
  straggling), then fades in 2 s. Near the eye (`w.bubbleLod.near`, the quality tier's) the release is drawn
  as bubbles too (`bubbleBurst`: growing, wobbling, breaking up, bursting in flecks); farther, only its plume.
- **The surface hides it** (`surfaceClutter`, once a second for each patch, `P.hide` 0..1): the rain's rings
  (all but gone at 8 mm/h), the wind's waves and whitecaps (from 3 m/s: a sea's sooner than a pond's), a current's
  chop (from 0.4 m/s), stirred water; each takes its share of what is left.
- **Its burble**: a noise at the patch on the surface (ai/perception.js `emitSound`, kind `bubbles`,
  `BUBBLE_DB` 44 dB at 1 m for a litre, +10·log10 litres; once each 2 s a patch): heard ~10 m off, not across
  the water. A guard's own side's burble is nothing to look into. A diver more than 0.8 m under makes no rings,
  wake or slosh up there (sim/wading.js): his bubbles are what gives him away.
- **Seen by those looking at the water** (ai/perception.js `noticePatch(obs, P, dt, ctx)`, `PATCH_SIGHT`): only
  in his field of view (`viewFactor`: behind him, never), with a clear line to it (the bank, a wall), within
  40 m × the light (`lightK`: the naked eye at night next to nothing; a torch's beam on it, night vision) ×
  √ how strongly it shows (less what the surface hides) × its size (√(r/0.6), at most 1.6) × the angle he looks
  down at it (from a tower more of it than from the bank); noticed over a moment as anything is (`noticeRate`),
  1.8× faster for an alert man (alerted, investigating, searching, engaged). One memory a maker
  (`obs.patchAware`): a trail of patches builds on what he has noticed. A man under water with a breathing world
  (`target.breathOut`, your `bubbleSrc`) is located by his bubbles (`perceive`, `BUBBLE_RANGE`) only once his patch
  is noticed; the squads' sight asks it the same way (`patchWorld`).
- **What the guard does** (ai/enemies.js `watchWater`, four times a second, `PATCH_WATCH`): a patch noticed of
  anyone not on his side (yours: hostile to the guards; a red guard's own divers: nothing) — a shout and
  `bubblesSeen`, his eyes kept on it (`e.lookAt`), his team sent (`investigate`) or he goes himself to the dry bank
  nearest it (`bankNear`); the trail followed (the diver's newest patch; a new bank once it moved 4 m); seen again
  while he watches, or alerted already, a burst into it from within 28 m, aimed 1.5 m under its middle
  (`fireAt`); forgotten 15 s after his last patch. `w.bubbleLog` keeps what was noticed and fired at.
- **Drawn on the one surface** (render/waterOptics.js `wBubblePatch`, on the sea (render/ocean.js) and the inland
  water (render/waterSurface.js) alike; uniforms `uWBubble`, `uWBubbleT` set by render/bubbles.js
  `updatePatches`): the middle domed by the upwelling and white where it boils hardest, rings of froth carried
  out and thinning, flecks popping over it, its slope on the surface's normal (the ripples running out); the
  nearest within the tier's reach, `TIER_SECTIONS.bubbles` (render/quality.js): ultra 8 patches to 260 m, 3 rings,
  drawn bubbles within 80 m; high 8 / 200 m / 3 / 60 m; medium 6 / 140 m / 2 / 40 m; low 4 / 90 m / 1 / 25 m;
  lowest 2 / 60 m / a plain fleck / 15 m. You see the same patches the guards do.
- **The showcase** `?scenario=diverBubbles` (src/scenarios.js; public/scenes/diverBubbles.scene.json): a channel
  ~2.8 m deep through a meadow, two blue scuba divers swimming along it under water from its west end, a red
  guard on his round on the north bank.
- **The cost** (test/diverBubbles.test.js): 32 patches and 96 plumes stepped with 12 guards looking at them four
  times a second: 0.11 ms a step in node; the showcase's guards' AI with the watch 0.8 ms a step; the
  patches' upload a frame 0.05 ms (0.1 at the 95th percentile) (8 slots in the shader, skipped when empty).

### Left

- The other water lookups (sim/seaLife.js `waterColumn`, sim/cetaceans.js `seaAt`, sim/shake.js `waterAt`,
  sim/stirrers.js `waterSurfaceAt`, physics/forces.js `waterLevelOfWorld`, walk/walk.js `waterAt`) still each
  their own (they agree on still water; only the model sees through a hull and knows the kinds): to move onto
  `waterBody` one at a time.
- Three ring systems beside the wave field: the wading rings (`w.wadeRings`), the cetaceans' (`w.splashRings`)
  and the shake's tremble; a tank's own bow rings (sim/tankCrush.js, the vehicles' file) now beside its wake.
- render/puddles.js (water spilled on floors) still flat blue quads, not the shared surface.
- The swash a little coarse at grazing views far off (the sea's mesh). Breath bubbles (EO): the squads' men
  watching the water see a diver by his patch but do not go to the bank or fire into it as a guard does; a
  round into the water does not reach the diver under it; the patch's burble is a sound you do not
  hear in the editor's preview (only the walk-through plays it: audio/burble.js); the surveillance cameras ask
  `perceive` without the world (a diver's bubbles there to be seen as before); a patch on a puddle or the rain's
  sheet is not drawn (no one dives there).
- The squad's men knocked into the water by other means than a throw (a fall off a deck, a slip) still settle
  to the swimming level as before.

## A cenote (models/cenote.js, sim/cenote.js; PLAN3 EZ)

A sinkhole in an island's limestone with the sea's water in it and a flooded passage out to the sea
(`?scenario=cenote`; the `island` model's `cenote`, `cenoteX`, `cenoteZ`, `cenoteRadius`, `cenoteRim`,
`cenoteDepth`, `cenoteHeading`, `cenoteBend`, `cenoteFish`, `cenoteWet`). It adds no water, weather or
renderer of its own kind: each part goes through the shared one.

| what | whose it is |
|---|---|
| the pool, the passage's water | the sea's (`waterAt`: kind `sea`); under the land `waterAt(…, { from })`, or `floodedAt(w, x, z)` → `{ kind: 'cave', surface (the roof), bed, depth, level, cave: true }` |
| the pool's surface | render/ocean.js (its `uStill` region: a third of the swell, no swash) |
| a jump's splash, cavity, bubbles | `startPlunge` / `intoWater` (sim/waterBody.js) |
| drops off the roots, the pours' feet | `w.drips` (render/rain.js, as the eaves'), `pressCavity` (the wave field) |
| the mist and the sun's shafts | a weather zone (`C.zone`: `fog`, `shafts`, `base`, `open: [rim, radius]`) in the media pass (render/media.js `uZ4`) |
| the sun's patch, the caustics, the passage's dark | render/waterSurface.js `setWaterCenote`, `addUnderwater` (`uWCen`, `uWCenSun`, `uWCaveA`, `uWCaveB`) |
| the roots and vines, the pours | render/cenote.js `CenoteRenderer` (two meshes, `cullStatic`) |
| the jumper, the diver | sim/acts.js actors (`jumpIn`, `caveDive`) |
| the fish | sim/seaLife.js (three areas the island brings; a school's `roam`) |

`world.cenotes[i]`: `{ c (the pool's middle on the sea's level), r (the opening), rBelow (the pool under the
lip), rim, floor, roof, sea, width, dir, path (the passage's middle line, a point a metre, from the pool's
middle out past the exit), mouth, middle, exit, length (m under rock), jump, stairTop, stairFoot, stairLow,
zone, wx }`.

`C.wx` (sim/cenote.js `stepCenotes`, `CENOTE_WX`): `store` (mm of rain the table holds), `run` (l/s into the
shaft while it rains), `drip` (l/s dripping after), `wet` (0..1 the walls), `mist` (0..1), `sun { lit, spot,
floor, elevation, strength }`, `drips [{ x, y, z, to, rate }]`, `streams [{ a, x, z, top, w, flow }]`.

- `cenoteSites(C)`: the hangers (roots, vines) and the lip's low places, seeded: the simulation's drips and
  the renderer's meshes are the same sites.
- `sunInCenote(C, sunDir)`: the share of the opening's disc of sunlight that lands on the water, where its
  patch lies on the water and (refracted, n 1.333) on the floor.
- `cenoteAt(w, p)`, `inPassage(C, x, z)`: which cenote a point is in.
- `jumpIn(sim, e, C, o)`, `caveDive(sim, e, C, o)`: the acts (C.jumps, C.dives count them; C.lastJump).

Tiers: render/quality.js `cenote` (0..3: what hangs, the pours, the drops; render/cenote.js `CENOTE_TIERS`).
Limits: PLAN3 EZ "Left".

## Water with weight and force (sim/waterForce.js; PLAN3 FL)

Try it: `?scenario=waterWorks` (the showcase **Water works**). The water carries its mass and its momentum into
the mechanics, through the one water (sim/waterBody.js), the one current (sim/stirrers.js `waterStirAt`) and the
one rigid-body world (physics/simPhysics.js, the furniture's bodies). Nothing new is a water of its own.

### The map: where the water moves, and where it pushes

| Water | How it moves | Its velocity | Pushes |
|---|---|---|---|
| voxel water (ponds, rivers' voxels, a breach's flooding: sim/water.js, sim/simulation.js `structure`) | a cellular automaton: a voxel with a fill (`fuel`) falls, slides down a step or spreads sideways by chance; a hull floods by Torricelli's inflow (`stepFlood`, its fractional remainder kept) | none | nothing by itself (Archimedes on what is in it: `waterBody`, `buoyancy`) |
| rivers (sim/river.js) | its voxels stand in reaches; the discharge Q through every station's section, v = Q / A | per station (`riverCurrent`) | the mills' paddles, floating loose things, swimmers, and now every body (below) |
| whirlpools (sim/stirrers.js `vortex`) | a function of time | Lamb–Oseen | the same |
| the sheet: the rain's run-off, a flood, a pond's surge, a spout's water on the ground (sim/rainPuddles.js `PuddleField`, sim/runoff.js) | the local inertial shallow-water equations on the column grid, a discharge per face, sub-stepped by its CFL limit, 4 times a second over its wet box | per column, q / d (`P.vx`, `P.vz`) | **now** through `waterStirAt` (capped at twice √(g·d)): everything reads it |
| drops (sim/zoneWater.js: fountains, now hoses) | each on its arc, kg and velocity | per drop | **now** the bodies and men they hit (below) |
| the sea (sim/seaState.js) | waves, tide | the waves' | the boats (their own models) |

### The forces

- **Drag by the relative velocity** (physics/forces.js `buoyancy({ flow, cd })`): each wet sample's linear drag
  is k·(u − v), and the wet part takes the form drag ½·ρ·Cd·A·|u − v|·(u − v) (A = 1.2·V_wet^⅔, at the wet part's
  middle; no more than takes it to the water's speed in a step). Both generators (sim/waterBody.js
  `waterForces`, physics/simPhysics.js) pass `waterFlow(w)`; the flow is looked up only for a body that was wet
  a substep before. A crate in a 2 m/s surge 0.3 m deep: ~200 N; it floats off and is carried.
- **Hydrostatic** (`hydrostatic(d1, d2, b)` = ½·ρ·g·b·(d₁² − d₂²); `hingeMoment(d, H, b)` about a face's top edge
  = ρ·g·b·(d·H·d' − (d + H)·d'²/2 + d'³/3), d' = min(d, H)): on the sluices' leaves.
- **A jet's momentum**: a drop that meets a body (its box) gives it kg·(v − v_body) (never downwards: it spreads
  off); a man takes it on his chest (a cylinder of 0.3 m, his height): the push held over `JET.hold` s past
  `JET.knock` (180 N) knocks him over (sim/flung.js `fling`, cause 'push'), wet through. A hose of 12 kg/s at
  24 m/s pushes ~290 N.
- **Waking**: every `WAKE_DT` (0.25 s) the furniture asleep in running sheet water (over 3 cm, over 0.15 m/s) is
  woken; a car standing in water deeper than 12 cm gets `carWater` (its chassis is not buoyant: the lift of its
  sealed lower body up to 0.5 m, 85 %; the current's drag on its side or its end) and is woken in a current.

### Containers (a bucket, a water butt, a tipping trough)

A furniture piece whose def has `holds` (models/furniturePieces.js: `R` or `hw`, `hd`, its inner `H`, its floor
`y0`, a `hinge`): sim/waterForce.js keeps `P.container` = { V m³, kg, held, s (the slosh), pour, caught, rain,
poured }.
- **Fills** from a spout's stream that lands in its mouth (`streamOf`: the arc tested against each mouth), a jet's
  drops into its mouth, the rain on its mouth (× how upright), the water it stands in over its rim (a weir,
  1.7·L·Δh^1.5), another container's pour.
- **Weighs**: the body's mass is its own plus the water's (`setMassProps`, its inertia scaled), and the water's
  weight is put at the water's middle (and taken off the body's), shifted to the low side as it tilts by the free
  surface (a²·tanθ / 3d a box, R²·tanθ / 4d a round one) and by the **slosh**: the first sloshing mode, ω² = g·k/R ·
  tanh(k·H/R), k = 1.841 (a bucket ~1.7 Hz), damped 8 %, driven by the container's own acceleration.
- **Tips and pours**: `heldVolume(spec, up)` is what it holds with the world's up in its frame (the water under
  the level of its lowest lip, 16 strips across its mouth); what no longer fits pours over the lip as a weir (or
  at once when it can hold none), into a container under the lip or onto the ground's sheet.
- **The tipping trough** (`tipTrough`): its axle low and to one side, an iron counterweight below and behind it:
  empty it rests against its stop; at ~45 l of its 100 the water's moment beats the counterweight's, and the
  further it turns the more it leans (the water over the axle, the counterweight's arm shortening); it dumps
  against its far stop (1.95 rad) and swings back. A HingeJoint to the world (physics/joints.js), its limits and
  its friction.

### Spouts, sluices, wheels

- **Spouts** (`w.spouts`: models/waterWorks.js `spout`, a race's culvert, a flume's lip; { p, v, Q, spread, from,
  until, feed }): the stream's arc every 0.5 s (or at once when what it feeds moves) to a container's mouth, an
  overshot wheel's top (`mill.inflow`), a water surface or the ground: the sheet's water there (`pourIntoSheet`,
  across its width for a wide one). A pond's feed (`feed`) is shut while its flushing gate is open.
- **Sluice gates** (`w.sluices`: models/waterWorks.js `sluice`): the leaf is wood voxels across an opening in the
  pond's front wall; the sheet stands against it (`reservoirs`: the pond's water laid on the sheet up to its level
  when the world is whole, `fillSheet`). The depths each side (`up`, `down`), the force and the moment are kept;
  let go at `openAt` or when the force beats `latch` (or `S.release`): its planks leave the grid, the sheet is laid
  again, and the leaf swings on its top hinge, I·θ̈ = M_water − m·g·(H/2)·sin θ − c·θ̇ (M_water the hydrostatic
  moment of its face as it stands, its foot swung up off the sill, and the momentum of the water running under
  it), up to its stop (1.35 rad). A flushing gate (`reclose`): with its pond down to `reclose` m it swings shut, its
  planks come back and its feed opens; full again, it goes again (the showcase's: about every 1.5–2 min).
- **Wheels** (sim/river.js mills, one degree of freedom: a hinge's): undershot (as before, the current's drag on
  the immersed paddles, now any current and the sheet's surface: a race fed as a sheet); overshot (`kind:
  'overshot'`, `turn`): `m.buckets` kg each, the spout's water into the bucket nearest where it comes down, held
  down the loaded side (to ~110° past the top), spilled towards the bottom (`m.spilled`, onto the sheet under it),
  the torque −g·R·Σ m_k·cos a_k, the water's inertia added. `damping` is its load (the work it drives: power =
  damping·ω²). models/waterWorks.js `waterWheel`: a race with its walls and a bed falling `fall` m in voxel steps
  to an undershot wheel (the water gathers speed down it, up to critical flow), or a flume over an overshot one.

In the showcase the undershot wheel turns at ~3.5 rpm in 260 l/s, the overshot at ~10 rpm on 35 l/s with a load
of 650 N·m·s (~700 W of fall at ~80 %); a faster stream turns a wheel faster (test/waterForce.test.js).

### Drawn

render/waterForce.js: the round containers' staves, floors and hoops (their furniture boxes `hide`: they are the
collision); the water in each container, level with the world, at its fill, narrower as it tilts, hidden past
~55°; the spouts' streams (a tube along the arc, or a sheet across a wide one) and the containers' pours, in the
waterfall's falling-water material (render/waterworks.js: streaks at the stream's speed, whiter low down); a
sluice's leaf of planks and straps swinging on its hinge bar once let go. render/waterworks.js: the overshot
wheel's sole board and the water in each bucket. Culling: cullStatic for the bodies' meshes, cullDynamic for the
streams' rebuilt geometry. The flowing water on the ground is the sheet's own renderer (render/rainPuddles.js).

### Costs

stepWaterForce 0.1–0.4 ms a step in the showcase (3–4 ms the one step a pond is laid on the sheet); nothing
without spouts, containers, sluices, push jets or water on the ground. The sheet's flow while the pond surges
~2.7 ms a step on average (node; its 4 Hz steps over the wet box, ~5 sub-steps in 1.6 m of water); the sheet laid
again when a gate opens or shuts (a scan of the grid, every minute or two). No new grid; the tiers' water budgets
(render/quality.js) untouched.

### Left

The voxel water has no velocity (a pond's voxels push nothing; a breach floods cellularly): what pushes is the
sheet, the rivers and the whirlpools. The sheet is 2.5-D (a beam or a bridge over a column is its floor).
Containers are furniture bodies (no voxel tubs; their hollow's lift not counted). No turbine; a wheel's work
drives nothing. A parked car is shoved, not floated off. Hydrostatic pressure on sluice leaves only.

## Known limits

- Moving through water and blood in it (PLAN3 DD): the wave field has no dispersion, so a fast body's
  V narrows with its speed (asin(c/V)) instead of keeping Kelvin's 19.5° in deep water, and a slow one
  in deep water sheds rings, not Kelvin's fan; it covers 40 m round the eye only (a boat's wake further
  off is its white water as before); the waves do not move floating things, nor the blood. The blood
  is one layer through the water's depth (no cloud sinking or rising, no plume under the surface seen
  from below the water); it does not go into the run-off's flow (a puddle's blood stays where it went
  in) nor out of the world's edge; past 96 tiles (~6 000 m²) a cloud spreads no further and new blood
  elsewhere is not added.

- Nature's forces (PLAN3 CZ): the tsunami is a run-up line over the ground (its front's speed, the
  water's height falling off inland, joined to the sea), not a solved shallow-water wave: it does not
  reflect, refract or funnel up a bay; its draw-back and set-up are of the whole sea at once. A tornado's funnel is the wind hose's points (no debris cloud of its own), and its wind in the air
  model is only where the air grid is; it tears a tree apart piece by piece (leaves and needles at
  22–25 m/s, twigs 30, bark and wood voxels 48–55), not a whole tree ripped out of the ground at one
  wind speed (FEAT-197). A comet stays where it is put (no orbit).

- Water on the land and the sea by its floor (PLAN3 CX): the run-off's sheet and the ponds' voxels are
  two models joined at the bank (a pond rises a voxel layer at a time, its surface spreading by the
  voxels' own slow random walk; the sheet over the banks is handed back to the run-off every 2 s);
  the voxel ground's moisture under a sheet is not the sheet's soaking (two soil stores); the
  evaporated water does not go into the air's humidity; a river's own source (sim/river.js) does not
  feel the rain; no undercutting of banks, no landslides (the mud is laid a voxel at a time where it
  settles); a big mudflow is not yet a force like a tsunami's bore: its flow's speed and pressure do
  not shove parked cars, loose objects, trees or agents as one mass (the sheet's current reaches
  people, loose bodies and cars only by its drag, and a car only where the water stands over its
  sills), and it does not rip a tree out of the ground (the trees are voxels the sheet runs past)
  (FEAT-197); the tide's range is the scene's (no amphidromes, no resonance; the diurnal part a fixed
  tenth); the shore's wave is one wave of the sea's peak period (no groups, no set waves), its
  phase from the travel-time field 8 m beyond the voxels fading into the open sea's; no rip
  currents, no longshore drift, no wave set-up; the boats feel the shore's wave as a plane wave over
  the hull.

What the weather, the sky and the water do not do yet, and what still looks wrong (moved from
docs/TODO.md on 2026-11-28; the ones to act on are also
items in the three plans indexed by [docs/TODO.md](../TODO.md)).

- The clouds' volume under a closed storm deck (office heliCall): the honeycomb is gone, a faint fine lattice
  of the interleaved-gradient jitter is left at a few frames a second (the blend with the frames before keeps
  little when frames are slow: `cloudBlend`). A per-frame rotated or blue-noise jitter would take the rest.
- Hail ([PLAN3 phase BQ](../plans/PLAN3.md#phase-bq--hail),
  [weather-sky-water.md](#hail-simhailjs-plan3-bq)): it falls straight down
  onto the tops of things (the wind does not drive it onto walls and windows); the cars' dents are
  data (`c.dents`), not drawn into the body; broken tiles fall as voxels (no tile shards); the AI's
  roof search is a straight scan (it may pick a roof behind a wall it cannot reach); a man under a
  crown counts as out in the open; not yet seen or heard in a browser (the machine was overloaded).
- Weather zones change rain, hail, fog, wind and temperature; the air grid itself keeps the world's
  wind (a zone's wind acts on trees and litter only).
- The night's beams: no soft edge where one meets a wall or the ground (a soft-particle depth test),
  no shadow inside it (a window's frame does not cut it); the weather zones' local fog not read; a
  signal flare's light still soldierFx's own.
- The exposure is worked out from the light model, not measured from the frame (no histogram);
  the intro's cinePost lens exposure comes on top; the town's glow only where the world says town.
- TankDuel at night: the ground was exactly black under the conjured night. Fixed by the browser
  check verify6 (adb2bcd): the hemisphere's share was cut to 40 % at night as if the environment
  map carried the sky, but the night's map is near black; it is kept whole by night now. The night
  pass night2 then set the night's exposure from the light model (render/nightLight.js), and
  verify7 saw the conjured night navy, not black. Left: its conjured fog barely shows at night.
- The ships' white water (render/ocean.js setShipFoam) is the frigates' only (world.frigates: not
  the boats, the submarine, the carrier); their wet band is fixed to the hull (its foam line, since
  water2, at the waves' height from the open sea's Gerstner sum; since water3 at the drawn
  surface's, their sideways shift taken in: render/ocean.js oceanRise; still the open sea's waves,
  no shoaling, no hull's lee).
