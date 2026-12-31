# The sky: sun, moon, stars, clouds and the night's light

The sky by the scene's date, time and place: the sun and the moon, eclipses, the stars, the planets,
meteors and the aurora, the cloud layer that grows and dies with the weather, and the light of the night.
Snow, ice and hail are in [snow, ice and hail](snow-ice-and-hail.md); the weather panel itself in
[the editor and tools](../editor/play.md#the-play-panel).

History: [FEAT-345](../../plans/history/AAA-plan.md#4-the-roadmap) (the physical sky and the aerial perspective, AAA A13),
[PLAN3 BW](../../plans/history/plan3-ba-bz.md#phase-bw--clouds-with-shading),
[DE](../../plans/history/plan3-da-dn.md#phase-de--clouds-by-the-weather-the-wind-on-the-map-bamboo),
[CI](../../plans/history/plan3-ca-cz.md#phase-ci--the-nights-light-and-the-fixes-after-the-seventh-browser-check).

## The time of day and the date

**Use it**: Weather › Sky (date, time of day, sun and moon; the same in Edit world), or the address:
`&time=hh:mm&day=N&clock=running&timeSpeed=60&lat=…&lon=…&tz=…`. Files: `src/sim/sky.js`, `src/render/sky.js`.

- **Where the sun and the moon stand**: for the date, the time and the place on the Earth (latitude,
  longitude, time zone; by default 51.5° N on Greenwich time). The sun by Meeus' chapter 25 (~1"; its
  elevation within ~0.1° of NOAA's, sunrise and sunset within a minute or two), the moon by his chapter 47
  (ELP-2000/82's main terms, ~10") seen from the ground (its parallax), both with the nutation and ΔT; the
  moon's phase from where the two stand.
- **The light**: the sunlight and its shadows come from the sun (golden low down, orange at the horizon), by
  night from the moon (as bright as its phase). The sky goes from day blue through the golden hour, the
  sunset's red round the sun, the civil and nautical twilight to a dark blue night with stars. The moon's
  disc is lit on the sun's side and its face drawn (`moonAlbedo` in render/sky.js: the maria where they are,
  Imbrium, Serenitatis, Tranquillitatis, Crisium, Procellarum and the rest, the highlands mottled with small
  craters, Tycho's and Copernicus's rays), at every phase and in the Earth's shadow.
- **The eye**: the sky's light and the eye's adaptation dim the night but never so far that you cannot see;
  fires, torches and candles stand out. The fog, the mirror of the sea and the ponds and the glitter on the
  water follow (the moon's at night).
- **On the ground**: the sun on the ground follows its height (Haurwitz's clear-sky curve through the clouds):
  it melts the snow and the ice; by night a clear sky cools them (frost) and the air at the ground is nearer
  its dew point (dew; dead fuels take up a little water).
- **The clock**: fixed (planned) or running from its start (× a time speed: 60 is a minute a second, with the
  simulation's own time speed on top). Running, the air is warmer in the afternoon and cooler before dawn.
  With "Season follows the date" the leaves and the grass follow the date. Without a date set a scene stands
  on its season's typical day; the carrier's world on 28 August at 09:48.
- **Indoors and underground** nothing changes (their own light), though the church's stained glass takes the
  sun's direction when the place is built.

## The night sky: eclipses, stars, planets, meteors, the aurora

Files: `src/sim/sky.js`, `src/sim/eclipses.js`, `src/sim/nightSky.js`, `src/sim/starCatalogue.js`,
`src/sim/aurora.js`, `src/render/sky.js`, `src/render/nightSky.js`; test/nightSky.test.js. Everything by the
scene's date, time and place. Try it:

- `?scenario=skyValley&date=2026-08-12&time=20:29&lat=42.34&lon=-3.7&tz=2`: the total eclipse over Burgos;
- `&date=2026-08-13&time=01:00`: a moonless night at the Perseids' peak, Saturn in the east;
- `?scenario=winterPass&date=2026-01-15&time=23:00&lat=69.65&lon=18.96&tz=1&kp=6`: the aurora over Tromsø.

### Eclipses on their real dates

From the sun's and the moon's own positions (no table).

- **Solar** (sim/sky.js `solarEclipse`): the moon's disc over the sun's seen from the place (both topocentric;
  their real radii and separation): magnitude, obscuration, and the light still coming past the moon
  (`sunLightPast`, the sun's limb darkened). The sky darkens by the log of that light (`eclipseDark`): half
  the sun is hardly noticed, 99 % dims it, totality is a deep twilight (`skyEl` −10°: the sky's colours, the
  eye, the ground's and the clouds' light, `night` and the agents' sight all follow it). The dome draws the
  moon's disc over the sun's (both magnified alike), the corona with its streamers and pink prominences near
  and in totality, and a sunset glow all round the horizon; the bright stars and the planets come out (the
  limiting magnitude ~3.5). The 12 August 2026 eclipse is total in Burgos at 18:29 UT, partial (0.93) in
  Paris; its greatest off Iceland (65.1° N, 25.9° W, 17:46 UT) as published.
- **Lunar** (`lunarEclipse`): the Earth's umbra and penumbra (Meeus 54, widened 2 % for the air) round the
  point opposite the sun; the moon's light left over its disc (the penumbra greys it, the umbra lets ~1/1000
  through); the disc drawn greyed in the penumbra and a dull copper-red in the umbra, darker to its middle, a
  bluish rim at its edge; the moonlight on the ground and in `skyLightOf` falls with it. The total eclipses
  of 14 March and 7 September 2025 and 3 March 2026 come out within 2 minutes and 0.01 of their published
  greatest times and umbral magnitudes.
- **Jump to the next one** (Weather › Sky › Eclipses): the next solar eclipse seen here, the next lunar one
  seen here (the moon up), the next total lunar one (a blood moon), or the next total solar eclipse (the
  place moved to where it is greatest: `nextEclipse(W, { here: false })`). The date and the time are set to
  its greatest. Its read-out under Sky: the eclipse and the aurora now.

### The moon, the stars, the planets

- **The moon by its height** (render/sky.js `moonTint`): its light through the air mass (extinction 0.09,
  0.15, 0.32 mag per air mass in red, green and blue, more in haze): white high up, yellow, then orange and
  red at the horizon; larger near the horizon (the moon illusion, ×1.3) and flattened a little by the
  refraction.
- **The stars** wheel round the celestial pole for the scene's latitude: the Yale Bright Star Catalogue (5th
  revised edition, Hoffleit & Warren 1991, NASA ADC / Harvard TDC: public domain; the 5080 stars to V 6.0,
  6 bytes each, 42 KB embedded in sim/starCatalogue.js, made by
  `node scripts/buildStarCatalogue.mjs <bsc5.json>` from the catalogue's JSON form,
  github.com/brettonw/YaleBrightStarCatalog). One matrix a moment turns them from J2000 to the scene
  (`starMatrix`: the precession IAU 1976, the apparent sidereal time, the latitude): Polaris stands at the
  latitude, Sirius, Vega and Arcturus within 0.1° of an independent sum. Their colour by the B−V index (the
  spectral type where the catalogue has none), their brightness by the magnitude against the limiting one
  (`limitingMag`: the twilight, the moon up, a town's glow, the haze and the weather's grey), dimmed by the
  air low down (0.22 mag per air mass) and twinkling the more air they are seen through.
- **The Milky Way**: a faint band in the dome along the galactic equator (`galacticMatrix`: its middle in
  Sagittarius, wider and brighter there and in Cygnus, mottled with star clouds, the Great Rift and the other
  dust lanes cut through it by noise; procedural). Seen only under a dark sky (the limiting magnitude over
  ~4.6: no moon, no town, no twilight).
- **The planets**: Venus, Mars, Jupiter and Saturn where they stand (Standish's Keplerian elements, JPL,
  1800–2050; Venus within 0.002° of Meeus' example 33.a, each opposition on its date within a degree), their
  magnitudes by distance and phase, their colours; the first four points of the stars' draw, steady.

### Falling stars

sim/nightSky.js `meteorRates`, `pickMeteor`; render/nightSky.js. The sporadic meteors any clear night (a few
an hour, more before dawn) and the showers on their solar longitudes with their radiants, rates and widths
(IMO): the Quadrantids (3–4 Jan), Lyrids (22 Apr), Eta Aquariids (6 May), Perseids (12–13 Aug), Orionids
(21 Oct), Leonids (17 Nov), Geminids (14 Dec); the rate by the radiant's height, the limiting magnitude and
the cloud. Each flies away from its radiant at its shower's speed; about one in sixty is a fireball
(green-white, seconds long, flaring). Their clock is the sky's (a running clock brings them faster).
`fire.view.skyR.night.spawnMeteor({ fireball: true })` throws one now. Meteor showers that strike the ground
and comets are [nature's forces](nature-forces.md#meteor-showers-and-comets).

### Northern and southern lights

sim/aurora.js `auroraAt`; Weather › Sky › Solar activity (Kp), `&kp=6`. The place's geomagnetic latitude
(the dipole's pole, 80.8° N 72.7° W), the auroral oval's equatorward edge at magnetic midnight (66.5° at Kp 0
to 48° at Kp 9, as NOAA's charts), its width growing with the storm; overhead under the oval, low over the
poleward horizon from nearer the equator (the arcs 105–320 km up over the Earth's curve, the tops' red seen
farthest), toward the equator from the polar cap; strongest round magnetic midnight, dimmed by the air low
down, only in the dark.

Drawn as a few curtains (ribbon meshes, a noise shader: fine rays moving along, folds drifting, green below,
red above, a pink lower fringe in a storm), behind the clouds; the lower edge fades out softly over a few
percent of the curtain's height, wavering along it; the rays two scales of streak at low contrast. It lights
a little: the hemisphere's light turns green and brighter on the snow, the water's sky colour with it, and
`skyLightOf` gains up to `LIGHT.aurora` (0.03: a strong aurora about a quarter moon's).

### By tier

render/nightSky.js `SKY_TIERS`: the stars drawn (to V 6.0 on high and ultra, 5.5 on medium, 5.0 low, 4.5
lowest: the catalogue is brightest first, a draw range), the Milky Way's noise octaves, the meteors at once
(4 on medium), the curtains and their segments (2 × 72 on medium). One points draw for the stars and
planets, one for the meteors, a draw per curtain; the catalogue decoded once, the matrix and the planets per
moment, the twinkle, meteors and the aurora's motion per frame.

## The physical sky

FEAT-345, the AAA roadmap's step A13 ([the AAA plan](../../plans/history/AAA-plan.md#4-the-roadmap), §1.13). Files:
`src/render/atmosphere.js` (the LUTs: pure maths, no three.js), `src/render/sky.js` (the dome draws them),
`src/render/aerialPerspective.js` (the far land's air, below); numbers in `src/files/rules/sky.json`; test:
`test/skyAerialTrim.test.js`.

**Before it** the dome was a keyed gradient by the sun's elevation (`KEYS` in render/sky.js: zenith, horizon, the glow
round the sun), the far land faded to one grey (the fog's colour, the horizon's) by the quality's haze (`preset.fog`, a
FogExp2 at least 0.0011/m on high and ultra), the same grey towards the sun and away from it.

**Now**, Hillaire's model (*A Scalable and Production Ready Sky and Atmosphere Rendering Technique*, EGSR 2020; written
from the paper, his MIT sample UnrealEngineSkyAtmosphere a reference for the LUTs' mappings):

- **The air**: Earth's (6360 km to 6460 km): Rayleigh (5.8, 13.6, 33.1 per 1000 km, 8 km scale height), Mie (4.0
  scattering, 4.4 extinction, 1.2 km, g 0.8, × 1 + 4 × the weather's fog as haze), ozone (a tent at 25 km), the ground's
  albedo 0.3. `atmosphere` in the rules.
- **The LUTs**: the transmittance (64 × 16, Bruneton's mapping) and the multi-scattering (16 × 16: the light scattered
  twice and more, Hillaire §5.5, 32 directions) baked when the haze changes (by 0.1: ~4 + ~24 ms, rare); the sky-view
  (its size the tier's, Hillaire's non-linear mapping: the horizon the middle row, the azimuth from the sun) baked when
  the sun has moved 0.5°, a tier's rows a frame (the old one drawn till the new one is whole; whole at once the first
  time). Never each frame: at the clock's normal pace a bake every ~2 minutes of the day.
- **Drawn into the dome**: by day the LUT's colour replaces the keyed gradient (`uSkyLutK.x`), its brightness matched to
  the keyed sky's (the LUT's zenith and horizon as bright as the keys', `matchGain`; at most `peak` 3 × the keys'
  brightest, so the low sun's glow does not blaze); the keyed twilight and night kept (the LUT's share fades from −2° to
  −8°), less of it under cloud (× 1 − grey), none in an eclipse or below the horizon. The sun's disc, the Milky Way, the
  clouds, the moon, the stars and the aurora are drawn over it as before. The environment map (PMREM of the dome) and so
  the sky's light on everything follow.
- **The same sun**: the LUT is baked for `state.sun.dir` (sim/sky.js), the one the dome's disc, the sunlight
  (render/view.js `lightDir`) and the clouds (render/clouds.js `setCloudLight`, `updateClouds(…, skyR.sunDir)`) take.

### The aerial perspective

Every material that takes the scene's fog (the library's, the PBR sets, the voxels and the smooth surface, the trees,
the figures, the ShaderMaterials built on three's fog chunks) fades with distance to **the sky's colour that way**, the
blue lost first: one named addition to three's fog chunks (`installAerialPerspective`, kept apart from the irradiance
probes' in the lights chunks), no patch of its own, no program key changed:

- the vertex hands the fragment the eye's ray in the world (`vFogWorldDir`: its length the distance);
- the fragment reads the sky's colour along it from a small table (`apSky`: 6 azimuths from the sun × 3 elevations, 0°,
  8°, 30°: the dome's own colour there, worked out on the CPU each frame by `SkyRenderer.domeAt`), multiplies the
  surface by the air's transmittance `exp(−apExt × d)` per channel (the atmosphere's extinction at the eye × `scale` 25:
  the land 3 km off as blue as 75 km would be) and adds the sky's colour × (1 − it);
- then the weather's fog as before over it, its colour turned to the sky's that way by `1 − 1.5 × fog` (a foggy day
  stays grey).

On the tiers with it (medium and up, an outdoor sky with a clock) it stands in for the quality's haze
(render/view.js `hazeOf`: `preset.fog` not applied). With `apParams.x` 0 (low, lowest, indoors, underground, under the
sea, in space, a ShaderMaterial that does not carry the uniforms) the fog chunk does exactly what three's did. On the
WebGPU path the same sums from the same arrays are a node in the scene's fog slot (render/tslAerial.js, WP-WGPU4:
[the WebGPU path](../rendering/renderer-core.md#the-webgpu-path)).

### By tier

`TIER_SECTIONS.skyLut` (render/quality.js, `tiers` in the rules); the costs are estimates (the bake on the CPU measured
in node, the GPU's by the instructions):

| tier | sky-view LUT | steps | rows a frame | aerial perspective | CPU: bake when the sun moves | GPU a frame |
| --- | --- | --- | --- | --- | --- | --- |
| ultra | 128 × 64 | 24 | 4 | on | ~40 ms over 16 frames (~2.5 ms each) | dome: one texture read; every fogged pixel ~25 ALU and 4 uniform reads (~0.2–0.4 ms at 1080p on an iGPU) |
| high | 96 × 48 | 20 | 6 | on | ~18 ms over 8 frames (~2.3 ms) | as ultra |
| medium | 64 × 32 | 16 | 16 | on | ~4 ms over 2 frames | as ultra |
| low | 48 × 24 | 12 | 24 | off: no haze (as before) | ~2 ms in one frame | the dome's texture read only |
| lowest | none: the keyed sky | | | off: the old fog | none | as before |

The table of the aerial perspective: 18 directions a frame on the CPU (~0.02 ms); the textures 64 KB at most (half
floats).

## Clouds

Files: `src/sim/clouds.js`, `src/render/clouds.js`, `src/render/lightningFlash.js`. Try it:
`?scenario=skyValley`, or the page `test/pages/clouds.html` (the sky alone, with a bench at each tier). The
layer (cumulus, stratus or storm; its cover and base: Weather › Cloud cover, Clouds, Cloud base) is one tiled
field drifting with the wind aloft and formed by the weather and the magicians' weather.

- **Medium and up**: the layer as a volume. Each pixel's ray is marched through it (`cloudSteps`): the
  density from the field (domed tops over flat bases, a storm's towers) worn by a small 3D noise, each step
  lit by the sun or the moon through the cloud toward it (`cloudLight`: self-shadowing), scattered forward
  (the silver lining), lit by the sky above and the ground below (dark undersides) and by lightning inside
  it. Marched at a share of the frame (`cloudRes`) and blended over frames. Each ray takes short steps first
  (`CLOUD_MARCH`), its light step jittered within ±30 %, and the noise that wears the edges is looked up
  twice, turned and scaled apart (`CLOUD_ERODE`). On high and ultra the sun's beams through the gaps
  (`cloudShafts`).
- **The march's jitter** is blue noise (`blueNoise`, 48² void and cluster, made once in ~40 ms), its tile
  shifted and its values turned by the golden ratio every frame. The frames before are held at low frame
  rates while the light on the clouds is steady (`cloudHold`: at least 0.75 kept; when the light changes it
  follows by the time alone, `cloudBlend`); where a direction was just outside the last frame (the picture's
  edge as the camera turns) the nearest of it is kept for a share (`uEdgeKeep`); the dome reads the picture
  through a tent of four taps ¾ of a texel round.
- **Low and lowest**, the environment map and the water's mirror: the flat layer shaded from the same field
  in the sky's shader (render/sky.js).
- **Shadows**: every material that wears `addCloudShadow` has the sun's light cut where the layer stands
  between it and the sun (the same field: two lookups).
- At night the stars are hidden by the cloud in front of each and by haze and fog; a lightning flash is
  capped by the exposure (the tone mapping's and the film camera's).

### Clouds by the weather

The sky **grows and dies with the weather** (sim/clouds.js `cloudTarget`, `stepCloudLife`, stepped by the
simulation each step as `sim.cloudLife`, in the sky's time: × the clock's speed when it runs). Three numbers
follow what the weather makes of them, each at its own pace:

- **growth** 0 fair-weather cumulus .. ~0.35 congestus .. 1 cumulonimbus. Warm, moist air lifted by the sun
  grows the heaps (humidity × warmth × sun: up to congestus without rain), a shower grows them on; lightning,
  hail, a downpour or a storm called by its kind is a cumulonimbus. It comes in ~4 min (time constant
  `CLOUD_LIFE.grow`) and goes in ~8 (`decay`): a storm builds over ~10 minutes and rains itself out more
  slowly.
- **sheet** 0 heaps .. 1 a sheet: steady rain (nimbostratus) or fog's low deck, unless the air is warm and
  moist enough to heap it into showers.
- **cover**: cloudCover's (the sunshine, the rain, the fog, the cover set) and more as the air nears
  saturation; new heaps form where the field's tops break the rising level.

`cloudLayer(weather, t, life)` turns them into the layer: as the heaps grow they **merge** (the field mixes
in a second one of cells four times as big, `uCloudMerge`; its spread kept so the cover is still the share of
the sky covered), **deepen** (520 m to 3.2 km), their base sinks (1200 to 700 m), they **darken** and grow
denser. Without a life (a page, a test) the layer is the steady state.

**Rain shafts** (`rainShaftAt`, the shaders' `rainShaft`/`rainAlong` in render/clouds.js): under the cores
of the heaps (the field's tops: a share of the sky growing with the rain, 10–45 %, always inside the cloud),
from the base to the ground, leaning downwind (the drops falling at ~7 m/s); a thinner veil under a sheet;
**virga** when the rain is light and the air under the base dry (the shaft ends in the air). Grey, lit by the
sky's and the ground's light, by the sun a little, by lightning; fading into the haze. Marched from the eye to
the layer (`cloudRain` steps: 6 medium, 8 high, 12 ultra) in front of the volume's clouds; three looks along
the way on the flat layer (low, lowest, the mirror, the environment).

**Lightning in the cloud**: in a grown cumulonimbus (growth over 0.6) it flashes in the sky at three for each
ground strike (the weather's `lightning`), in the deepest of a few places looked at round the eye
(`stormCoreNear`): the cloud's core lit from inside (render/view.js `lightning`). Ground strikes are in
[trees, lightning and the volcano](trees-lightning-volcano.md#lightning).

## The night's light

Files: `src/render/nightLight.js`, `src/render/lightBeams.js`, `src/sim/lights.js`. Try it:
`?scenario=windowEntryNight`, `?scenario=surveilPost`.

- **The night as the agents see it**: the same light model as the AI's (ai/perception.js `skyLightOf`: the
  moon by its phase and height and its eclipse, the stars, the aurora, a solar eclipse's darkness, the cloud
  cover) lights the scene, and the eye is adapted to it (the exposure 1.9–2.8 by how dark it is). A town's
  glow on the horizon and on the clouds' undersides where the world says it is a town (`world.city`,
  `world.cityGlow`); the night's tone in the grade (render/post.js `uNight`: the dim parts grey-blue, the
  contrast eased).
- **The sky's light by the sun's and the moon's height** (render/skyLight.js `skyLight`, its numbers
  src/files/rules/skyLight.json; FEAT-492, WP-PAGESCENES2): the sunlight fading in at the horizon and stronger the
  higher the sun (cut to what passes the moon in an eclipse), the moonlight by its phase and height, never less than
  the night sky's own light by night, the clouds' light above the weather and their horizon's warmth, the sky's light
  between the night's and the day's, where the light comes from (`skyLightDir`) and its colour (`skyLightColor`).
  One rule for the world's view (render/view.js applySky) and the clouds page (test/pages/clouds.html), which had a
  copy of it.
- **Beams**: torches, weapon lights, flood lights and cars' headlights drawn as light scattered in the air
  (render/lightBeams.js): seen in fog, mist on a damp night, rain, falling snow and the smoke each runs
  through; thin in clear air, gone by day; soft to the rim and along their length. Each throws a spot: the
  pools of real spot lights, and a soft disc on the face its beam meets for the rest. By the tier (`beam`: 0
  smooth; 1 smoke sampled along it and drifting motes; 2 more sides and a hot core).
- **Lightning**: the bolts' strokes on a capped frame clock (render/view.js `BOLT_STEP`), so a slow frame does
  not skip a stroke or its flash; the fog lit with the sky for the flash.
- The frigates' stern lanterns are lit by night (render/frigate.js `setLanterns`).

## Limits

- The physical sky (FEAT-345): the WebGPU path has the LUT (WP-HEADGPU) and the aerial perspective (WP-WGPU4), not the
  volume clouds yet; no aerial-perspective froxels (the table by direction stands in: no light
  shafts, the shadowed air not darker); the LUTs on the CPU (a GPU bake would let the sky-view follow the sun every frame);
  the clouds not in the aerial perspective; the multi-scattering bake (~24 ms) is a hitch when the weather's fog
  changes; the eye's height fixed (200 m), not the camera's.
- The night's beams: no soft edge where one meets a wall or the ground (a soft-particle depth test), no
  shadow inside it (a window's frame does not cut it); the weather zones' local fog not read; a signal
  flare's light still soldierFx's own.
- The exposure is worked out from the light model, not measured from the frame (no histogram); the intro's
  cinePost lens exposure comes on top; the town's glow only where the world says town.
- TankDuel at night: its conjured fog barely shows at night.
